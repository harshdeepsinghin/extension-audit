import io
import csv
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from datetime import datetime

from app.db import get_db
from app import models

router = APIRouter(prefix="/reports", tags=["Reports"])


def _csv_safe(value):
    """Neutralize spreadsheet formulas in extension-controlled text."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@"):
        return "'" + value
    return value


@router.get("/export")
def export_csv_report(db: Session = Depends(get_db)):
    """
    Generates a CSV report summarizing findings for all current extensions.
    """
    # Create an in-memory string buffer
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Write header
    writer.writerow([
        "CWS Extension ID", "Extension Name", "Developer", "Version", 
        "Total Risk Score", "Classification", "Recommendation", 
        "Permission Score", "Code Score", "Privacy Score", 
        "Reputation Score", "Maintenance Score", "First Seen", "Last Scanned"
    ])
    
    # Fetch current versions
    current_versions = db.query(models.ExtensionVersion).filter(
        models.ExtensionVersion.is_current == True
    ).all()
    
    for ver in current_versions:
        ext = ver.extension
        score = ver.risk_score
        
        row = [
            ext.extension_id,
            ext.name,
            ext.developer,
            ver.version,
            score.total_score if score else 0.0,
            score.classification if score else "Safe",
            score.recommendation if score else "Allow",
            score.permission_score if score else 0.0,
            score.code_score if score else 0.0,
            score.privacy_score if score else 0.0,
            score.reputation_score if score else 0.0,
            score.maintenance_score if score else 0.0,
            ext.first_seen.strftime("%Y-%m-%d %H:%M:%S") if ext.first_seen else "",
            ext.last_scanned.strftime("%Y-%m-%d %H:%M:%S") if ext.last_scanned else ""
        ]
        writer.writerow([_csv_safe(cell) for cell in row])
        
    # Reset stream position to start
    output.seek(0)
    
    # Generate filename
    filename = f"extension_security_report_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.csv"
    
    return StreamingResponse(
        io.BytesIO(output.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
