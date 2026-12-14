from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime

# Permissions
class PermissionSchema(BaseModel):
    id: int
    permission_name: str
    type: str # api / host
    risk_weight: int

    class Config:
        from_attributes = True

# Findings
class FindingSchema(BaseModel):
    id: int
    category: str
    rule_id: str
    severity: str
    file_path: str
    line_number: Optional[int] = None
    snippet: Optional[str] = None
    description: Optional[str] = None

    class Config:
        from_attributes = True

# Reputation
class ReputationSchema(BaseModel):
    store_rating: float
    install_count: str
    last_store_update: Optional[str] = None
    developer_verified: bool
    privacy_policy_url: Optional[str] = None
    fetched_at: datetime

    class Config:
        from_attributes = True

# Risk Score
class RiskScoreSchema(BaseModel):
    permission_score: float
    code_score: float
    privacy_score: float
    reputation_score: float
    maintenance_score: float
    total_score: float
    classification: str
    recommendation: str
    computed_at: datetime

    class Config:
        from_attributes = True

# Extension Version Schema (Simple and detailed)
class ExtensionVersionSchema(BaseModel):
    id: int
    version: str
    scanned_at: datetime
    is_current: bool
    permission_diff: Optional[str] = None

    class Config:
        from_attributes = True

class ExtensionVersionDetailSchema(ExtensionVersionSchema):
    manifest_json: str
    permissions: List[PermissionSchema] = []
    findings: List[FindingSchema] = []
    risk_score: Optional[RiskScoreSchema] = None

# Extension Schema (Base)
class ExtensionSchema(BaseModel):
    id: int
    extension_id: str
    name: Optional[str] = None
    developer: Optional[str] = None
    current_version: Optional[str] = None
    first_seen: datetime
    last_scanned: datetime
    store_url: Optional[str] = None
    logo_url: Optional[str] = None

    class Config:
        from_attributes = True

# Extension Detail (including current version detail & reputation)
class ExtensionDetailSchema(ExtensionSchema):
    reputation: Optional[ReputationSchema] = None
    current_version_detail: Optional[ExtensionVersionDetailSchema] = None
    versions: List[ExtensionVersionSchema] = []

# Scan Request
class ExtensionScanRequest(BaseModel):
    source: str = Field(..., description="cws_id, crx, or manifest")
    value: str = Field(..., description="Extension ID, file path (if uploaded), or raw manifest string")

# Update Request (PATCH metadata)
class ExtensionUpdateRequest(BaseModel):
    name: Optional[str] = None
    developer: Optional[str] = None
    store_url: Optional[str] = None

# Employees
class EmployeeBase(BaseModel):
    name: str
    email: str
    department: Optional[str] = None

class EmployeeCreate(EmployeeBase):
    pass

class EmployeeUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    department: Optional[str] = None

class EmployeeSchema(EmployeeBase):
    id: int
    
    class Config:
        from_attributes = True

class EmployeeDetailSchema(EmployeeSchema):
    extensions: List[ExtensionSchema] = []
    max_risk_score: float = 0.0
    risk_classification: str = "Safe"

# Dashboard Overview
class DashboardSummary(BaseModel):
    total_extensions: int
    safe_count: int
    low_count: int
    medium_count: int
    high_count: int
    critical_count: int
    avg_risk_score: float
    most_requested_risky_permission: Optional[str] = None
    top_risky_extensions: List[ExtensionSchema] = []

class PermissionHeatmapItem(BaseModel):
    permission_name: str
    count: int
    risk_weight: int
    type: str
