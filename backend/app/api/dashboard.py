from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List, Dict, Any, Optional

from app.db import get_db
from app import models, schemas
from app.seed import seed_db

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

@router.post("/seed")
def seed_dashboard_data(db: Session = Depends(get_db)):
    """
    Seeds the database with mock extensions, findings, and employee data for demo purposes.
    """
    try:
        seed_db()
        return {"status": "success", "message": "Demo data seeded successfully."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Seeding failed: {str(e)}")


@router.get("/summary", response_model=schemas.DashboardSummary)
def get_dashboard_summary(db: Session = Depends(get_db)):
    """
    Computes summary counters, averages, and lists for the dashboard home.
    """
    # Fetch current versions
    current_versions = db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.is_current == True
    ).all()
    
    total_extensions = db.query(models.Extension).count()
    
    # Classifications
    safe = 0
    low = 0
    medium = 0
    high = 0
    critical = 0
    score_sum = 0.0
    
    scored_count = 0
    
    for v in current_versions:
        if v.risk_score:
            score_sum += v.risk_score.total_score
            scored_count += 1
            
            cls = v.risk_score.classification.lower()
            if cls == "safe":
                safe += 1
            elif cls == "low":
                low += 1
            elif cls == "medium":
                medium += 1
            elif cls == "high":
                high += 1
            elif cls == "critical":
                critical += 1
                
    avg_score = round(score_sum / scored_count, 1) if scored_count > 0 else 0.0
    
    # Get top risky extensions (limit 5)
    # Join extension versions with risk scores and extension
    top_risky_db = db.query(models.Extension).join(
        models.ExtensionVersion, models.Extension.id == models.ExtensionVersion.extension_id
    ).join(
        models.RiskScore, models.ExtensionVersion.id == models.RiskScore.extension_version_id
    ).filter(
        models.ExtensionVersion.is_current == True
    ).order_by(
        models.RiskScore.total_score.desc()
    ).limit(5).all()
    
    top_risky_schemas = [schemas.ExtensionSchema.from_orm(ext) for ext in top_risky_db]
    
    # Determine the most requested risky permission
    # Risky permissions are those with risk_weight >= 15
    risky_perms_query = db.query(
        models.Permission.permission_name,
        func.count(models.Permission.id).label("cnt")
    ).join(
        models.ExtensionVersion, models.Permission.extension_version_id == models.ExtensionVersion.id
    ).filter(
        models.ExtensionVersion.is_current == True,
        models.Permission.risk_weight >= 15
    ).group_by(
        models.Permission.permission_name
    ).order_by(
        func.count(models.Permission.id).desc()
    ).first()
    
    most_requested = risky_perms_query[0] if risky_perms_query else None
    
    return schemas.DashboardSummary(
        total_extensions=total_extensions,
        safe_count=safe,
        low_count=low,
        medium_count=medium,
        high_count=high,
        critical_count=critical,
        avg_risk_score=avg_score,
        most_requested_risky_permission=most_requested,
        top_risky_extensions=top_risky_schemas
    )

@router.get("/heatmap", response_model=List[schemas.PermissionHeatmapItem])
def get_permission_heatmap(db: Session = Depends(get_db)):
    """
    Generates data representing permission frequencies across the organization.
    Useful for building permission distribution charts.
    """
    permissions_summary = db.query(
        models.Permission.permission_name,
        models.Permission.type,
        models.Permission.risk_weight,
        func.count(models.Permission.id).label("count")
    ).join(
        models.ExtensionVersion, models.Permission.extension_version_id == models.ExtensionVersion.id
    ).filter(
        models.ExtensionVersion.is_current == True
    ).group_by(
        models.Permission.permission_name,
        models.Permission.type,
        models.Permission.risk_weight
    ).order_by(
        func.count(models.Permission.id).desc()
    ).all()
    
    result = []
    for item in permissions_summary:
        result.append(schemas.PermissionHeatmapItem(
            permission_name=item[0],
            type=item[1],
            risk_weight=item[2],
            count=item[3]
        ))
        
    return result
