import os
import tempfile
import pytest
from app.analysis.manifest_parser import parse_manifest_data, get_permission_risk
from app.analysis.js_scanner import JSScanner
from app.analysis.risk_engine import calculate_risk_scores, parse_install_count, calculate_maintenance_score
from datetime import datetime

def test_manifest_parser():
    mock_manifest = """
    {
        "name": "Secure Extension",
        "version": "1.2.3",
        "manifest_version": 3,
        "author": "Security Team",
        "permissions": [
            "storage",
            "tabs"
        ],
        "host_permissions": [
            "https://*.google.com/*",
            "<all_urls>"
        ]
    }
    """
    parsed = parse_manifest_data(mock_manifest)
    
    assert parsed["name"] == "Secure Extension"
    assert parsed["version"] == "1.2.3"
    assert parsed["manifest_version"] == 3
    assert parsed["developer"] == "Security Team"
    assert "storage" in parsed["permissions"]
    assert "tabs" in parsed["permissions"]
    assert "https://*.google.com/*" in parsed["host_permissions"]
    assert "<all_urls>" in parsed["host_permissions"]

def test_permission_risk_mapping():
    assert get_permission_risk("storage") == 5
    assert get_permission_risk("tabs") == 15
    assert get_permission_risk("cookies") == 30
    assert get_permission_risk("webRequest") == 50
    assert get_permission_risk("<all_urls>") == 30

def test_js_scanner_rules():
    # Setup temporary rules and scanner
    # For testing, we can write a tiny temporary file and scan it
    code_content = """
    // Normal JS file
    const x = 5;
    
    // Rule 1 test
    eval("console.log('malicious')");
    
    // Rule 11 test
    const analytics = "https://google-analytics.com/collect";
    """
    
    with tempfile.NamedTemporaryFile(suffix=".js", delete=False, mode="w", encoding="utf-8") as temp_file:
        temp_file.write(code_content)
        temp_path = temp_file.name

    try:
        scanner = JSScanner()
        findings = scanner.scan_file(temp_path, "mock_file.js")
        
        # Verify findings
        rule_ids = [f["rule_id"] for f in findings]
        
        # Should detect eval_usage and analytics_trackers
        assert "eval_usage" in rule_ids
        assert "analytics_trackers" in rule_ids
        
        # Check severity of eval_usage
        eval_finding = next(f for f in findings if f["rule_id"] == "eval_usage")
        assert eval_finding["severity"] == "High"
        
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)

def test_install_count_parser():
    assert parse_install_count("1,000,000+") == 1000000
    assert parse_install_count("50K+") == 50000
    assert parse_install_count("2M+") == 2000000
    assert parse_install_count("500") == 500

def test_risk_scoring_engine():
    permissions = [
        {"permission_name": "storage", "type": "api", "risk_weight": 5},
        {"permission_name": "cookies", "type": "api", "risk_weight": 30}
    ]
    findings = [
        {"category": "code", "rule_id": "eval_usage", "severity": "High"},
        {"category": "privacy", "rule_id": "analytics_trackers", "severity": "Medium"}
    ]
    reputation = {
        "fetched_successfully": True,
        "store_rating": 4.5,
        "install_count": "100,000+",
        "last_store_update": "June 2026",
        "developer_verified": True
    }
    
    scores = calculate_risk_scores(permissions, findings, reputation)
    
    assert scores["permission_score"] == 35.0 # 5 + 30
    assert scores["code_score"] == 50.0       # High (35) + Medium (15)
    assert scores["classification"] in ["Safe", "Low", "Medium", "High", "Critical"]
    assert scores["total_score"] > 0


def test_maintenance_score_uses_current_date():
    now = datetime(2030, 6, 1)
    assert calculate_maintenance_score("June 2030", now=now) == 0.0
    assert calculate_maintenance_score("June 2029", now=now) == 30.0
    assert calculate_maintenance_score("June 2028", now=now) == 60.0
    assert calculate_maintenance_score("June 2027", now=now) == 100.0
    assert calculate_maintenance_score(None, now=now) == 30.0


def test_risk_score_exact_values_and_classification():
    permissions = [
        {"permission_name": "storage", "type": "api", "risk_weight": 5},
        {"permission_name": "cookies", "type": "api", "risk_weight": 30},
    ]
    findings = [
        {"category": "code", "rule_id": "eval_usage", "severity": "High"},
        {"category": "privacy", "rule_id": "analytics_trackers", "severity": "Medium"},
    ]
    reputation = {
        "fetched_successfully": True,
        "store_rating": 4.5,
        "install_count": "100,000+",
        "last_store_update": "June 2026",
        "developer_verified": True,
    }

    scores = calculate_risk_scores(permissions, findings, reputation)

    assert scores["permission_score"] == 35.0
    assert scores["code_score"] == 50.0
    assert scores["privacy_score"] == 20.0
    assert scores["reputation_score"] == 3.3
    assert scores["maintenance_score"] == 0.0
    assert scores["total_score"] == 29.0
    assert scores["classification"] == "Low"


def test_missing_reputation_uses_documented_fallback_weights():
    scores = calculate_risk_scores(
        [{"permission_name": "cookies", "type": "api", "risk_weight": 30}],
        [{"category": "code", "rule_id": "eval_usage", "severity": "High"}],
        None,
    )
    expected = round(30 * 0.40 + 35 * 0.40 + 0 * 0.20, 1)
    assert scores["total_score"] == expected
    assert scores["reputation_score"] == 0.0


def test_manifest_parser_reads_mv3_optional_host_permissions():
    parsed = parse_manifest_data(
        """
        {
            "name": "Optional Hosts",
            "version": "1.0.0",
            "manifest_version": 3,
            "permissions": ["storage"],
            "optional_permissions": ["tabs"],
            "optional_host_permissions": ["https://*.example.com/*"]
        }
        """
    )
    assert parsed["optional_permissions"] == ["tabs"]
    assert "https://*.example.com/*" in parsed["host_permissions"]
