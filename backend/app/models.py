from sqlalchemy import Column, Integer, String, Boolean, Float, DateTime, ForeignKey, Text, Table
from sqlalchemy.orm import relationship
from datetime import datetime
from app.db import Base

class EmployeeExtension(Base):
    __tablename__ = "employee_extensions"
    
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="CASCADE"), primary_key=True)
    extension_id = Column(Integer, ForeignKey("extensions.id", ondelete="CASCADE"), primary_key=True)
    installed_at = Column(DateTime, default=datetime.utcnow)

class Extension(Base):
    __tablename__ = "extensions"

    id = Column(Integer, primary_key=True, index=True)
    extension_id = Column(String, unique=True, index=True, nullable=False) # CWS ID
    name = Column(String, index=True)
    developer = Column(String)
    current_version = Column(String)
    first_seen = Column(DateTime, default=datetime.utcnow)
    last_scanned = Column(DateTime, default=datetime.utcnow)
    store_url = Column(String)
    logo_url = Column(String, nullable=True)

    # Relationships
    versions = relationship("ExtensionVersion", back_populates="extension", cascade="all, delete-orphan")
    reputation = relationship("Reputation", back_populates="extension", uselist=False, cascade="all, delete-orphan")
    employees = relationship("Employee", secondary="employee_extensions", back_populates="extensions")

class ExtensionVersion(Base):
    __tablename__ = "extension_versions"

    id = Column(Integer, primary_key=True, index=True)
    extension_id = Column(Integer, ForeignKey("extensions.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(String, nullable=False)
    manifest_json = Column(Text) # Stored as text (JSON string)
    scanned_at = Column(DateTime, default=datetime.utcnow)
    permission_diff = Column(Text, nullable=True) # JSON details of changes
    is_current = Column(Boolean, default=True, index=True)

    # Relationships
    extension = relationship("Extension", back_populates="versions")
    permissions = relationship("Permission", back_populates="version", cascade="all, delete-orphan")
    findings = relationship("Finding", back_populates="version", cascade="all, delete-orphan")
    risk_score = relationship("RiskScore", back_populates="version", uselist=False, cascade="all, delete-orphan")

class Permission(Base):
    __tablename__ = "permissions"

    id = Column(Integer, primary_key=True, index=True)
    extension_version_id = Column(Integer, ForeignKey("extension_versions.id", ondelete="CASCADE"), nullable=False, index=True)
    permission_name = Column(String, nullable=False, index=True)
    type = Column(String, nullable=False) # 'api' or 'host'
    risk_weight = Column(Integer, default=0, index=True)

    # Relationships
    version = relationship("ExtensionVersion", back_populates="permissions")

class Finding(Base):
    __tablename__ = "findings"

    id = Column(Integer, primary_key=True, index=True)
    extension_version_id = Column(Integer, ForeignKey("extension_versions.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String, nullable=False) # 'code', 'privacy', 'network'
    rule_id = Column(String, nullable=False)
    severity = Column(String, nullable=False) # 'Low', 'Medium', 'High', 'Critical'
    file_path = Column(String, nullable=False)
    line_number = Column(Integer)
    snippet = Column(Text)
    description = Column(Text)

    # Relationships
    version = relationship("ExtensionVersion", back_populates="findings")

class Reputation(Base):
    __tablename__ = "reputation"

    extension_id = Column(Integer, ForeignKey("extensions.id", ondelete="CASCADE"), primary_key=True)
    store_rating = Column(Float, default=0.0)
    install_count = Column(String, default="0") # Band e.g. "10,000+"
    last_store_update = Column(String) # String from store (e.g. "June 12, 2026")
    developer_verified = Column(Boolean, default=False)
    privacy_policy_url = Column(String)
    fetched_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    extension = relationship("Extension", back_populates="reputation")

class RiskScore(Base):
    __tablename__ = "risk_scores"

    extension_version_id = Column(Integer, ForeignKey("extension_versions.id", ondelete="CASCADE"), primary_key=True)
    permission_score = Column(Float, default=0.0)
    code_score = Column(Float, default=0.0)
    privacy_score = Column(Float, default=0.0)
    reputation_score = Column(Float, default=0.0)
    maintenance_score = Column(Float, default=0.0)
    total_score = Column(Float, default=0.0)
    classification = Column(String, default="Safe") # Safe, Low, Medium, High, Critical
    recommendation = Column(String, default="Allow")
    computed_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    version = relationship("ExtensionVersion", back_populates="risk_score")

class Employee(Base):
    __tablename__ = "employees"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    department = Column(String)

    # Relationships
    extensions = relationship("Extension", secondary="employee_extensions", back_populates="employees")
