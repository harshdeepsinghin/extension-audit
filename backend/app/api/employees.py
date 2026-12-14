import csv
import io
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from sqlalchemy.orm import Session
from typing import List, Optional

from app.db import get_db
from app import models, schemas
from app.services.scan_tasks import get_or_create_placeholder_extension, background_scan_cws_extension

router = APIRouter(prefix="/employees", tags=["Employees"])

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
                needs_scan = db.query(models.Extension).filter(
                    models.Extension.extension_id == ext_id,
                    models.Extension.versions.any()
                ).first() is None
                extension = get_or_create_placeholder_extension(db, ext_id)
                if needs_scan:
                    # Queue for background scanning (covers brand-new extensions and
                    # ones stuck from a previously failed/incomplete scan)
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
            background_tasks.add_task(background_scan_cws_extension, eid)
            
        return {
            "message": f"Successfully parsed roster file.",
            "imported_rows": imported_count,
            "skipped_rows": skipped_count,
            "new_extensions_queued": len(new_extensions)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"CSV import failed: {str(e)}")

@router.post("", response_model=schemas.EmployeeSchema, status_code=201)
def create_employee(payload: schemas.EmployeeCreate, db: Session = Depends(get_db)):
    """
    Creates a single employee record.
    """
    existing = db.query(models.Employee).filter(models.Employee.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="An employee with this email already exists.")

    employee = models.Employee(
        name=payload.name,
        email=payload.email,
        department=payload.department
    )
    db.add(employee)
    db.commit()
    db.refresh(employee)
    return employee

@router.delete("", status_code=204)
def delete_all_employees(db: Session = Depends(get_db)):
    """
    Deletes every employee and their extension associations.
    Useful for clearing demo/imported data before re-importing a roster CSV.
    """
    db.query(models.EmployeeExtension).delete()
    db.query(models.Employee).delete()
    db.commit()
    return None

@router.patch("/{id}", response_model=schemas.EmployeeSchema)
def update_employee(id: int, payload: schemas.EmployeeUpdate, db: Session = Depends(get_db)):
    """
    Updates editable fields for an employee: name, email, department.
    """
    employee = db.query(models.Employee).filter(models.Employee.id == id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found.")

    if payload.email is not None and payload.email != employee.email:
        existing = db.query(models.Employee).filter(models.Employee.email == payload.email).first()
        if existing:
            raise HTTPException(status_code=400, detail="An employee with this email already exists.")
        employee.email = payload.email
    if payload.name is not None:
        employee.name = payload.name
    if payload.department is not None:
        employee.department = payload.department

    db.commit()
    db.refresh(employee)
    return employee

@router.delete("/{id}", status_code=204)
def delete_employee(id: int, db: Session = Depends(get_db)):
    """
    Deletes a single employee and their extension associations.
    """
    employee = db.query(models.Employee).filter(models.Employee.id == id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found.")

    db.query(models.EmployeeExtension).filter(
        models.EmployeeExtension.employee_id == employee.id
    ).delete()
    db.delete(employee)
    db.commit()
    return None

@router.get("", response_model=List[schemas.EmployeeDetailSchema])
def list_employees(db: Session = Depends(get_db)):
    """
    Lists all employees in the roster with their associated extensions, max risk score, and classification.
    """
    employees = db.query(models.Employee).all()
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
            
            # Fetch current version score
            curr_ver = db.query(models.ExtensionVersion).filter(
                models.ExtensionVersion.extension_id == ext.id,
                models.ExtensionVersion.is_current == True
            ).first()
            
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
