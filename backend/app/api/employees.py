import csv
import io
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from sqlalchemy.orm import Session
from typing import List, Optional

from app.db import get_db
from app import models, schemas
from app.api.extensions import perform_scan_sync

router = APIRouter(prefix="/employees", tags=["Employees"])

def background_scan_cws_extension(db_session_factory, extension_id: str):
    """
    Background job helper to scan CWS extension by ID.
    We pass a db session factory or open/close a new session to avoid thread sharing.
    """
    from app.db import SessionLocal
    db = SessionLocal()
    try:
        # Check if it was already scanned by another task
        ext = db.query(models.Extension).filter(models.Extension.extension_id == extension_id).first()
        # If the name is placeholder and starts with "Fetching", scan it
        if ext and (ext.name == f"Fetching details for {extension_id}" or not ext.versions):
            try:
                perform_scan_sync(db, extension_id=extension_id)
            except Exception as e:
                print(f"Background scan failed for {extension_id}: {e}")
                # Update placeholder name to reflect scan error
                ext.name = f"Scan failed for {extension_id}"
                db.commit()
    finally:
        db.close()

@router.post("/import")
def import_roster(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    """
    Imports organization roster from CSV.
    Expected CSV columns: employee_name, employee_email, department, extension_id
    Automatically queues un-scanned extension IDs for background analysis.
    """
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="File must be a CSV roster.")
        
    try:
        content = file.file.read().decode("utf-8")
        csv_reader = csv.reader(io.StringIO(content))
        
        header = next(csv_reader, None)
        # Standardize headers: lowercase and stripped
        header_map = {}
        if header:
            header_map = {col.lower().strip().replace(" ", "_"): idx for idx, col in enumerate(header)}
            
        # Determine column indexes
        name_idx = header_map.get("employee_name", header_map.get("name", 0))
        email_idx = header_map.get("employee_email", header_map.get("email", 1))
        dept_idx = header_map.get("department", 2)
        ext_idx = header_map.get("extension_id", 3)
        
        imported_count = 0
        skipped_count = 0
        new_extensions = set()
        
        for row in csv_reader:
            if not row or len(row) < 2:
                continue
                
            try:
                name = row[name_idx].strip()
                email = row[email_idx].strip()
                dept = row[dept_idx].strip() if len(row) > dept_idx else "General"
                ext_id = row[ext_idx].strip() if len(row) > ext_idx else None
            except IndexError:
                skipped_count += 1
                continue
                
            if not email or "@" not in email:
                skipped_count += 1
                continue
                
            # 1. Get or create employee
            employee = db.query(models.Employee).filter(models.Employee.email == email).first()
            if not employee:
                employee = models.Employee(
                    name=name,
                    email=email,
                    department=dept
                )
                db.add(employee)
                db.commit()
                db.refresh(employee)
                
            # 2. Get or create extension placeholder if ID given
            if ext_id and len(ext_id) == 32:
                extension = db.query(models.Extension).filter(models.Extension.extension_id == ext_id).first()
                if not extension:
                    extension = models.Extension(
                        extension_id=ext_id,
                        name=f"Fetching details for {ext_id}",
                        developer="Pending Scan",
                        current_version="0.0.0"
                    )
                    db.add(extension)
                    db.commit()
                    db.refresh(extension)
                    
                    # Queue for background scanning
                    new_extensions.add(ext_id)
                
                # Create association if not exists
                assoc = db.query(models.EmployeeExtension).filter(
                    models.EmployeeExtension.employee_id == employee.id,
                    models.EmployeeExtension.extension_id == extension.id
                ).first()
                
                if not assoc:
                    assoc = models.EmployeeExtension(
                        employee_id=employee.id,
                        extension_id=extension.id
                    )
                    db.add(assoc)
                    db.commit()
            
            imported_count += 1
            
        # Add background tasks for new extensions
        for eid in new_extensions:
            background_tasks.add_task(background_scan_cws_extension, db, eid)
            
        return {
            "message": f"Successfully parsed roster file.",
            "imported_rows": imported_count,
            "skipped_rows": skipped_count,
            "new_extensions_queued": len(new_extensions)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"CSV import failed: {str(e)}")

from sqlalchemy.orm import Session, joinedload, selectinload

@router.get("", response_model=List[schemas.EmployeeDetailSchema])
def list_employees(db: Session = Depends(get_db)):
    """
    Lists all employees in the roster with their associated extensions, max risk score, and classification.
    Eagerly loads extension relationships to eliminate N+1 database roundtrips.
    """
    employees = db.query(models.Employee).options(
        selectinload(models.Employee.extensions).selectinload(models.Extension.versions).joinedload(models.ExtensionVersion.risk_score)
    ).all()
    results = []
    
    for emp in employees:
        emp_detail = schemas.EmployeeDetailSchema(
            id=emp.id,
            name=emp.name,
            email=emp.email,
            department=emp.department,
            extensions=[]
        )
        
        max_score = 0.0
        
        for ext in emp.extensions:
            # Add to list
            emp_detail.extensions.append(schemas.ExtensionSchema.from_orm(ext))
            
            # Get current version score from memory
            curr_ver = next((v for v in ext.versions if v.is_current), None)
            
            if curr_ver and curr_ver.risk_score:
                score = curr_ver.risk_score.total_score
                if score > max_score:
                    max_score = score
                    
        emp_detail.max_risk_score = max_score
        
        # Classification for employee
        if max_score <= 20:
            classification = "Safe"
        elif max_score <= 40:
            classification = "Low"
        elif max_score <= 60:
            classification = "Medium"
        elif max_score <= 80:
            classification = "High"
        else:
            classification = "Critical"
            
        emp_detail.risk_classification = classification
        results.append(emp_detail)
        
    # Sort by risk score (descending)
    results.sort(key=lambda x: x.max_risk_score, reverse=True)
    return results
