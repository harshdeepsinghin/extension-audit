import os
import json
import shutil
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import datetime

from app.db import get_db
from app import models, schemas
from app.config import settings
from app.analysis.manifest_parser import parse_manifest_data, get_permission_risk
from app.analysis.js_scanner import JSScanner, extract_crx_or_zip
from app.analysis.reputation import fetch_cws_reputation, download_crx_from_cws
from app.analysis.risk_engine import calculate_risk_scores
from app.analysis.recommendation import get_recommendation, get_recommendation_explanation

router = APIRouter(prefix="/extensions", tags=["Extensions"])

def perform_scan_sync(
    db: Session,
    extension_id: str,
    manifest_str: Optional[str] = None,
    zip_path: Optional[str] = None
) -> models.Extension:
    """
    Performs core extension analysis synchronously.
    Handles manifest extraction, reputation lookup, JS scanning, and scoring.
    """
    # 1. Fetch reputation if extension ID is available
    reputation_data = None
    store_url = None
    developer = "Unknown Developer"
    name = "Unknown Extension"
    
    if extension_id and not zip_path and not manifest_str:
        # CWS ID Flow
        # Scrape store reputation
        import asyncio
        reputation_data = asyncio.run(fetch_cws_reputation(extension_id))
        store_url = reputation_data.get("store_url")
        developer = reputation_data.get("developer") or "Unknown Developer"
        name = reputation_data.get("name") or f"Extension {extension_id}"
        
        # Download CRX
        crx_filename = f"{extension_id}.crx"
        crx_path = os.path.join(settings.DATA_DIR, "downloads", crx_filename)
        os.makedirs(os.path.dirname(crx_path), exist_ok=True)
        
        downloaded = asyncio.run(download_crx_from_cws(extension_id, crx_path))
        if not downloaded:
            raise ValueError("Failed to download extension from Chrome Web Store.")
        
        zip_path = crx_path

    # 2. Extract contents if zip_path is available
    extracted_dir = None
    parsed_manifest = None
    
    if zip_path:
        extract_folder_name = extension_id or f"upload_{int(datetime.utcnow().timestamp())}"
        extracted_dir = os.path.join(settings.DATA_DIR, "extensions", extract_folder_name)
        
        if os.path.exists(extracted_dir):
            shutil.rmtree(extracted_dir)
            
        success = extract_crx_or_zip(zip_path, extracted_dir)
        if not success:
            raise ValueError("Failed to extract ZIP/CRX package.")
            
        manifest_file_path = os.path.join(extracted_dir, "manifest.json")
        if not os.path.exists(manifest_file_path):
            raise ValueError("Extension package missing manifest.json.")
            
        with open(manifest_file_path, "r", encoding="utf-8", errors="ignore") as f:
            manifest_str = f.read()

    if not manifest_str:
        raise ValueError("No manifest file provided or extracted.")

    # 3. Parse manifest
    parsed_manifest = parse_manifest_data(manifest_str)
    if not name or name == "Unknown Extension":
        name = parsed_manifest["name"]
    if not developer or developer == "Unknown Developer":
        developer = parsed_manifest["developer"]
    version_str = parsed_manifest["version"]

    # 4. Check if extension already exists
    # Use extension_id if CWS flow, otherwise use generated ID or Name slug
    final_ext_id = extension_id or f"local_{name.lower().replace(' ', '_')}"
    
    logo_url = None
    if reputation_data:
        logo_url = reputation_data.get("logo_url")

    db_ext = db.query(models.Extension).filter(models.Extension.extension_id == final_ext_id).first()
    if not db_ext:
        db_ext = models.Extension(
            extension_id=final_ext_id,
            name=name,
            developer=developer,
            current_version=version_str,
            store_url=store_url,
            logo_url=logo_url,
            first_seen=datetime.utcnow(),
            last_scanned=datetime.utcnow()
        )
        db.add(db_ext)
        db.commit()
        db.refresh(db_ext)
    else:
        db_ext.last_scanned = datetime.utcnow()
        db_ext.current_version = version_str
        db_ext.name = name
        db_ext.developer = developer
        if logo_url:
            db_ext.logo_url = logo_url
        db.commit()

    # 5. Check if version already exists
    # Mark old versions as non-current
    db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.extension_id == db_ext.id
    ).update({models.ExtensionVersion.is_current: False})
    
    db_version = db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.extension_id == db_ext.id,
        models.ExtensionVersion.version == version_str
    ).first()

    has_permission_creep = False
    permission_diff_json = None
    
    # Analyze permissions for diff if previous version exists
    prev_version = db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.extension_id == db_ext.id
    ).order_by(models.ExtensionVersion.scanned_at.desc()).first()
    
    if prev_version:
        # Load previous permissions
        prev_perms = [p.permission_name for p in prev_version.permissions]
        curr_perms = parsed_manifest["permissions"] + parsed_manifest["host_permissions"]
        new_perms = [p for p in curr_perms if p not in prev_perms]
        removed_perms = [p for p in prev_perms if p not in curr_perms]
        
        if new_perms:
            has_permission_creep = True
            permission_diff_json = json.dumps({
                "added": new_perms,
                "removed": removed_perms
            })

    if db_version:
        # Delete existing permissions/findings to overwrite
        db.query(models.Permission).filter(models.Permission.extension_version_id == db_version.id).delete()
        db.query(models.Finding).filter(models.Finding.extension_version_id == db_version.id).delete()
        if db_version.risk_score:
            db.delete(db_version.risk_score)
        
        db_version.scanned_at = datetime.utcnow()
        db_version.is_current = True
        db_version.permission_diff = permission_diff_json
        db_version.manifest_json = manifest_str
        db.commit()
    else:
        db_version = models.ExtensionVersion(
            extension_id=db_ext.id,
            version=version_str,
            manifest_json=manifest_str,
            scanned_at=datetime.utcnow(),
            permission_diff=permission_diff_json,
            is_current=True
        )
        db.add(db_version)
        db.commit()
        db.refresh(db_version)

    # 6. Save Permissions
    permissions_list = []
    # Regular Permissions
    for p in parsed_manifest["permissions"]:
        weight = get_permission_risk(p)
        db_perm = models.Permission(
            extension_version_id=db_version.id,
            permission_name=p,
            type="api",
            risk_weight=weight
        )
        db.add(db_perm)
        permissions_list.append({"permission_name": p, "type": "api", "risk_weight": weight})

    # Host Permissions
    for p in parsed_manifest["host_permissions"]:
        weight = get_permission_risk(p)
        db_perm = models.Permission(
            extension_version_id=db_version.id,
            permission_name=p,
            type="host",
            risk_weight=weight
        )
        db.add(db_perm)
        permissions_list.append({"permission_name": p, "type": "host", "risk_weight": weight})

    db.commit()

    # 7. Run Code Scanning
    findings_list = []
    if extracted_dir:
        scanner = JSScanner()
        raw_findings = scanner.scan_directory(extracted_dir)
        for f in raw_findings:
            db_finding = models.Finding(
                extension_version_id=db_version.id,
                category=f["category"],
                rule_id=f["rule_id"],
                severity=f["severity"],
                file_path=f["file_path"],
                line_number=f["line_number"],
                snippet=f["snippet"],
                description=f["description"]
            )
            db.add(db_finding)
            findings_list.append(f)
        db.commit()

    # 8. Save Reputation
    if reputation_data:
        db_rep = db.query(models.Reputation).filter(models.Reputation.extension_id == db_ext.id).first()
        if db_rep:
            db_rep.store_rating = reputation_data["store_rating"]
            db_rep.install_count = reputation_data["install_count"]
            db_rep.last_store_update = reputation_data["last_store_update"]
            db_rep.developer_verified = reputation_data["developer_verified"]
            db_rep.privacy_policy_url = reputation_data["privacy_policy_url"]
            db_rep.fetched_at = datetime.utcnow()
        else:
            db_rep = models.Reputation(
                extension_id=db_ext.id,
                store_rating=reputation_data["store_rating"],
                install_count=reputation_data["install_count"],
                last_store_update=reputation_data["last_store_update"],
                developer_verified=reputation_data["developer_verified"],
                privacy_policy_url=reputation_data["privacy_policy_url"],
                fetched_at=datetime.utcnow()
            )
            db.add(db_rep)
        db.commit()
    else:
        # Check if existing reputation exists, otherwise keep it None
        db_rep = db.query(models.Reputation).filter(models.Reputation.extension_id == db_ext.id).first()

    # 9. Compute Risk Score
    rep_dict = None
    if db_rep:
        rep_dict = {
            "fetched_successfully": True,
            "store_rating": db_rep.store_rating,
            "install_count": db_rep.install_count,
            "last_store_update": db_rep.last_store_update,
            "developer_verified": db_rep.developer_verified
        }
        
    scores = calculate_risk_scores(permissions_list, findings_list, rep_dict)
    
    # 10. Recommend Action
    rec_action = get_recommendation(
        scores["classification"],
        scores["total_score"],
        has_permission_creep,
        rep_dict
    )
    
    db_score = models.RiskScore(
        extension_version_id=db_version.id,
        permission_score=scores["permission_score"],
        code_score=scores["code_score"],
        privacy_score=scores["privacy_score"],
        reputation_score=scores["reputation_score"],
        maintenance_score=scores["maintenance_score"],
        total_score=scores["total_score"],
        classification=scores["classification"],
        recommendation=rec_action,
        computed_at=datetime.utcnow()
    )
    db.add(db_score)
    db.commit()
    
    return db_ext

def perform_scan_stateless(
    extension_id: Optional[str] = None,
    manifest_str: Optional[str] = None,
    zip_path: Optional[str] = None
) -> schemas.ExtensionDetailSchema:
    """
    Performs core extension analysis statelessly without DB writes.
    Handles manifest extraction, reputation lookup, JS scanning, and scoring.
    """
    reputation_data = None
    store_url = None
    developer = "Unknown Developer"
    name = "Unknown Extension"
    
    if extension_id and not zip_path and not manifest_str:
        import asyncio
        reputation_data = asyncio.run(fetch_cws_reputation(extension_id))
        store_url = reputation_data.get("store_url")
        developer = reputation_data.get("developer") or "Unknown Developer"
        name = reputation_data.get("name") or f"Extension {extension_id}"
        
        crx_filename = f"{extension_id}.crx"
        crx_path = os.path.join(settings.DATA_DIR, "downloads", crx_filename)
        os.makedirs(os.path.dirname(crx_path), exist_ok=True)
        
        downloaded = asyncio.run(download_crx_from_cws(extension_id, crx_path))
        if not downloaded:
            raise ValueError("Failed to download extension from Chrome Web Store.")
        
        zip_path = crx_path

    extracted_dir = None
    if zip_path:
        extract_folder_name = extension_id or f"stateless_{int(datetime.utcnow().timestamp())}"
        extracted_dir = os.path.join(settings.DATA_DIR, "extensions", extract_folder_name)
        
        if os.path.exists(extracted_dir):
            shutil.rmtree(extracted_dir)
            
        success = extract_crx_or_zip(zip_path, extracted_dir)
        if not success:
            raise ValueError("Failed to extract ZIP/CRX package.")
            
        manifest_file_path = os.path.join(extracted_dir, "manifest.json")
        if not os.path.exists(manifest_file_path):
            raise ValueError("Extension package missing manifest.json.")
            
        with open(manifest_file_path, "r", encoding="utf-8", errors="ignore") as f:
            manifest_str = f.read()

    if not manifest_str:
        raise ValueError("No manifest file provided or extracted.")

    parsed_manifest = parse_manifest_data(manifest_str)
    if not name or name == "Unknown Extension":
        name = parsed_manifest["name"]
    if not developer or developer == "Unknown Developer":
        developer = parsed_manifest["developer"]
    version_str = parsed_manifest["version"]
    final_ext_id = extension_id or f"local_{name.lower().replace(' ', '_')}"
    logo_url = reputation_data.get("logo_url") if reputation_data else None

    permissions_list = []
    perm_schemas = []
    for idx, p in enumerate(parsed_manifest["permissions"]):
        weight = get_permission_risk(p)
        permissions_list.append({"permission_name": p, "type": "api", "risk_weight": weight})
        perm_schemas.append(schemas.PermissionSchema(
            id=idx + 1, permission_name=p, type="api", risk_weight=weight
        ))
    for idx, p in enumerate(parsed_manifest["host_permissions"]):
        weight = get_permission_risk(p)
        permissions_list.append({"permission_name": p, "type": "host", "risk_weight": weight})
        perm_schemas.append(schemas.PermissionSchema(
            id=len(parsed_manifest["permissions"]) + idx + 1, permission_name=p, type="host", risk_weight=weight
        ))

    findings_list = []
    finding_schemas = []
    if extracted_dir:
        scanner = JSScanner()
        raw_findings = scanner.scan_directory(extracted_dir)
        for idx, f in enumerate(raw_findings):
            findings_list.append(f)
            finding_schemas.append(schemas.FindingSchema(
                id=idx + 1,
                category=f["category"],
                rule_id=f["rule_id"],
                severity=f["severity"],
                file_path=f["file_path"],
                line_number=f.get("line_number"),
                snippet=f.get("snippet", ""),
                description=f["description"]
            ))

    rep_schema = None
    rep_dict = None
    if reputation_data:
        rep_dict = {
            "fetched_successfully": True,
            "store_rating": reputation_data.get("store_rating", 0.0),
            "install_count": reputation_data.get("install_count", "0"),
            "last_store_update": reputation_data.get("last_store_update"),
            "developer_verified": reputation_data.get("developer_verified", False)
        }
        rep_schema = schemas.ReputationSchema(
            store_rating=reputation_data.get("store_rating", 0.0),
            install_count=reputation_data.get("install_count", "0"),
            last_store_update=reputation_data.get("last_store_update"),
            developer_verified=reputation_data.get("developer_verified", False),
            privacy_policy_url=reputation_data.get("privacy_policy_url"),
            fetched_at=datetime.utcnow()
        )

    scores = calculate_risk_scores(permissions_list, findings_list, rep_dict)
    rec_action = get_recommendation(
        scores["classification"],
        scores["total_score"],
        False,
        rep_dict
    )

    risk_score_schema = schemas.RiskScoreSchema(
        permission_score=scores["permission_score"],
        code_score=scores["code_score"],
        privacy_score=scores["privacy_score"],
        reputation_score=scores["reputation_score"],
        maintenance_score=scores["maintenance_score"],
        total_score=scores["total_score"],
        classification=scores["classification"],
        recommendation=rec_action,
        computed_at=datetime.utcnow()
    )

    now = datetime.utcnow()
    ver_detail = schemas.ExtensionVersionDetailSchema(
        id=1,
        version=version_str,
        scanned_at=now,
        is_current=True,
        permission_diff=None,
        manifest_json=manifest_str,
        permissions=perm_schemas,
        findings=finding_schemas,
        risk_score=risk_score_schema
    )

    ver_schema = schemas.ExtensionVersionSchema(
        id=1,
        version=version_str,
        scanned_at=now,
        is_current=True,
        permission_diff=None
    )

    return schemas.ExtensionDetailSchema(
        id=0,
        extension_id=final_ext_id,
        name=name,
        developer=developer,
        current_version=version_str,
        first_seen=now,
        last_scanned=now,
        store_url=store_url,
        logo_url=logo_url,
        reputation=rep_schema,
        current_version_detail=ver_detail,
        versions=[ver_schema]
    )

@router.post("/scan", response_model=schemas.ExtensionDetailSchema)
def scan_extension(
    payload: schemas.ExtensionScanRequest
):
    """
    Statelessly scans a Chrome Web Store extension by ID or checks manifest directly.
    Returns calculated risk report without server DB persistence.
    """
    if payload.source == "cws_id":
        cws_id = payload.value.strip()
        if len(cws_id) != 32:
            raise HTTPException(status_code=400, detail="Invalid Chrome Web Store ID format. Must be 32 characters.")
        try:
            return perform_scan_stateless(extension_id=cws_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Scan error: {str(e)}")
            
    elif payload.source == "manifest":
        try:
            return perform_scan_stateless(extension_id=None, manifest_str=payload.value)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Manifest parse error: {str(e)}")
            
    else:
        raise HTTPException(status_code=400, detail="Unsupported source. Use 'cws_id' or 'manifest'. For ZIP uploads, use /scan/file.")

@router.post("/scan/file", response_model=schemas.ExtensionDetailSchema)
def scan_zip_file(
    file: UploadFile = File(...)
):
    """
    Uploads and statelessly scans an extension in ZIP or CRX format.
    """
    if not file.filename.endswith((".zip", ".crx")):
        raise HTTPException(status_code=400, detail="File must be a .zip or .crx extension package.")
        
    upload_dir = os.path.join(settings.DATA_DIR, "uploads")
    os.makedirs(upload_dir, exist_ok=True)
    temp_file_path = os.path.join(upload_dir, file.filename)
    
    try:
        with open(temp_file_path, "wb") as f:
            shutil.copyfileobj(file.file, f)
            
        return perform_scan_stateless(extension_id=None, zip_path=temp_file_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"File scan error: {str(e)}")
    finally:
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)

from sqlalchemy.orm import Session, joinedload, selectinload

@router.get("", response_model=List[schemas.ExtensionDetailSchema])
def list_extensions(
    risk: Optional[str] = None,
    permission: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Lists extensions with optional filters for risk level, permission name, and text search.
    Eagerly loads relationships for maximum query performance.
    """
    query = db.query(models.Extension).options(
        joinedload(models.Extension.reputation),
        selectinload(models.Extension.versions).options(
            joinedload(models.ExtensionVersion.risk_score),
            selectinload(models.ExtensionVersion.permissions),
            selectinload(models.ExtensionVersion.findings)
        )
    )
    
    if search:
        search_filter = f"%{search}%"
        query = query.filter(
            models.Extension.name.ilike(search_filter) |
            models.Extension.developer.ilike(search_filter) |
            models.Extension.extension_id.ilike(search_filter)
        )
        
    extensions = query.all()
    results = []
    
    for ext in extensions:
        # Get current version from memory
        curr_ver = next((v for v in ext.versions if v.is_current), None)
        
        if not curr_ver:
            continue
            
        # Apply risk classification filter
        if risk and curr_ver.risk_score and curr_ver.risk_score.classification.lower() != risk.lower():
            continue
            
        # Apply permission filter
        if permission:
            has_perm = any(p.permission_name == permission for p in curr_ver.permissions)
            if not has_perm:
                continue
                
        # Format response
        ext_schema = schemas.ExtensionDetailSchema.from_orm(ext)
        
        # Attach reputation
        if ext.reputation:
            ext_schema.reputation = schemas.ReputationSchema.from_orm(ext.reputation)
            
        # Attach current version details
        findings_schemas = [schemas.FindingSchema.from_orm(f) for f in curr_ver.findings]
        permissions_schemas = [schemas.PermissionSchema.from_orm(p) for p in curr_ver.permissions]
        
        score_schema = None
        if curr_ver.risk_score:
            score_schema = schemas.RiskScoreSchema.from_orm(curr_ver.risk_score)
            
        ver_detail = schemas.ExtensionVersionDetailSchema(
            id=curr_ver.id,
            version=curr_ver.version,
            scanned_at=curr_ver.scanned_at,
            is_current=curr_ver.is_current,
            permission_diff=curr_ver.permission_diff,
            manifest_json=curr_ver.manifest_json,
            permissions=permissions_schemas,
            findings=findings_schemas,
            risk_score=score_schema
        )
        
        ext_schema.current_version_detail = ver_detail
        
        # History list
        history = sorted(ext.versions, key=lambda v: v.scanned_at, reverse=True)
        ext_schema.versions = [schemas.ExtensionVersionSchema.from_orm(v) for v in history]
        
        results.append(ext_schema)
        
    return results

@router.get("/{id}", response_model=schemas.ExtensionDetailSchema)
def get_extension_detail(id: int, db: Session = Depends(get_db)):
    """
    Fetches details of a specific extension by database ID.
    Eagerly loads all version, permission, finding, and reputation relationships.
    """
    ext = db.query(models.Extension).options(
        joinedload(models.Extension.reputation),
        selectinload(models.Extension.versions).options(
            joinedload(models.ExtensionVersion.risk_score),
            selectinload(models.ExtensionVersion.permissions),
            selectinload(models.ExtensionVersion.findings)
        )
    ).filter(models.Extension.id == id).first()
    
    if not ext:
        raise HTTPException(status_code=404, detail="Extension not found.")
        
    # Get current version from pre-loaded versions
    curr_ver = next((v for v in ext.versions if v.is_current), None)
    
    ext_schema = schemas.ExtensionDetailSchema.from_orm(ext)
    
    if ext.reputation:
        ext_schema.reputation = schemas.ReputationSchema.from_orm(ext.reputation)
        
    if curr_ver:
        findings_schemas = [schemas.FindingSchema.from_orm(f) for f in curr_ver.findings]
        permissions_schemas = [schemas.PermissionSchema.from_orm(p) for p in curr_ver.permissions]
        
        score_schema = None
        if curr_ver.risk_score:
            score_schema = schemas.RiskScoreSchema.from_orm(curr_ver.risk_score)
            
        ver_detail = schemas.ExtensionVersionDetailSchema(
            id=curr_ver.id,
            version=curr_ver.version,
            scanned_at=curr_ver.scanned_at,
            is_current=curr_ver.is_current,
            permission_diff=curr_ver.permission_diff,
            manifest_json=curr_ver.manifest_json,
            permissions=permissions_schemas,
            findings=findings_schemas,
            risk_score=score_schema
        )
        ext_schema.current_version_detail = ver_detail
        
    # Load all version history from pre-loaded versions
    history = sorted(ext.versions, key=lambda v: v.scanned_at, reverse=True)
    ext_schema.versions = [schemas.ExtensionVersionSchema.from_orm(v) for v in history]
    
    return ext_schema

@router.post("/{id}/rescan", response_model=schemas.ExtensionSchema)
def rescan_extension(id: int, db: Session = Depends(get_db)):
    """
    Triggers a fresh download and scan of an extension (only works for CWS extensions).
    """
    ext = db.query(models.Extension).filter(models.Extension.id == id).first()
    if not ext:
        raise HTTPException(status_code=404, detail="Extension not found.")
        
    if ext.extension_id.startswith("local_"):
        raise HTTPException(status_code=400, detail="Cannot automatically rescan uploaded extensions without a CWS ID.")
        
    try:
        updated_ext = perform_scan_sync(db, extension_id=ext.extension_id)
        return updated_ext
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Rescan failed: {str(e)}")

@router.delete("/{id}", status_code=204)
def delete_extension(id: int, db: Session = Depends(get_db)):
    """
    Permanently deletes an extension and all its associated data
    (versions, permissions, findings, reputation, risk scores, employee links).
    """
    ext = db.query(models.Extension).filter(models.Extension.id == id).first()
    if not ext:
        raise HTTPException(status_code=404, detail="Extension not found.")

    # Cascade delete versions and their children
    versions = db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.extension_id == ext.id
    ).all()
    for v in versions:
        db.query(models.Permission).filter(models.Permission.extension_version_id == v.id).delete()
        db.query(models.Finding).filter(models.Finding.extension_version_id == v.id).delete()
        if v.risk_score:
            db.delete(v.risk_score)
        db.delete(v)

    # Delete reputation
    rep = db.query(models.Reputation).filter(models.Reputation.extension_id == ext.id).first()
    if rep:
        db.delete(rep)

    # Delete employee_extensions links
    db.query(models.EmployeeExtension).filter(
        models.EmployeeExtension.extension_id == ext.id
    ).delete()

    db.delete(ext)
    db.commit()
    return None


@router.patch("/{id}", response_model=schemas.ExtensionSchema)
def update_extension_metadata(
    id: int,
    payload: schemas.ExtensionUpdateRequest,
    db: Session = Depends(get_db)
):
    """
    Updates editable metadata fields: name, developer, store_url.
    """
    ext = db.query(models.Extension).filter(models.Extension.id == id).first()
    if not ext:
        raise HTTPException(status_code=404, detail="Extension not found.")

    if payload.name is not None:
        ext.name = payload.name
    if payload.developer is not None:
        ext.developer = payload.developer
    if payload.store_url is not None:
        ext.store_url = payload.store_url

    db.commit()
    db.refresh(ext)
    return ext


@router.get("/{id}/history", response_model=List[schemas.ExtensionVersionDetailSchema])
def get_extension_version_history(id: int, db: Session = Depends(get_db)):
    """
    Retrieves full details of all version scans for an extension to compare diffs.
    """
    ext = db.query(models.Extension).filter(models.Extension.id == id).first()
    if not ext:
        raise HTTPException(status_code=404, detail="Extension not found.")
        
    versions = db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.extension_id == ext.id
    ).order_by(models.ExtensionVersion.scanned_at.desc()).all()
    
    result = []
    for v in versions:
        findings_schemas = [schemas.FindingSchema.from_orm(f) for f in v.findings]
        permissions_schemas = [schemas.PermissionSchema.from_orm(p) for p in v.permissions]
        
        score_schema = None
        if v.risk_score:
            score_schema = schemas.RiskScoreSchema.from_orm(v.risk_score)
            
        ver_detail = schemas.ExtensionVersionDetailSchema(
            id=v.id,
            version=v.version,
            scanned_at=v.scanned_at,
            is_current=v.is_current,
            permission_diff=v.permission_diff,
            manifest_json=v.manifest_json,
            permissions=permissions_schemas,
            findings=findings_schemas,
            risk_score=score_schema
        )
        result.append(ver_detail)
        
    return result
