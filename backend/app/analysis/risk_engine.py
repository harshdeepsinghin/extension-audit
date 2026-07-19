import re
from datetime import datetime
from typing import List, Dict, Any, Tuple, Optional
from app.analysis.manifest_parser import get_permission_risk

def parse_install_count(installs_str: str) -> int:
    """Helper to parse install string (e.g., '1,000,000+' or '10K') to integer."""
    if not installs_str:
        return 0
    
    cleaned = installs_str.replace(",", "").replace("+", "").strip().lower()
    
    # Handle formats like '10k', '1m'
    if 'k' in cleaned:
        try:
            return int(float(cleaned.replace('k', '')) * 1000)
        except ValueError:
            pass
    elif 'm' in cleaned:
        try:
            return int(float(cleaned.replace('m', '')) * 1000000)
        except ValueError:
            pass
            
    try:
        return int(cleaned)
    except ValueError:
        return 0

def calculate_maintenance_score(last_update_str: Optional[str]) -> float:
    """
    Computes maintenance risk score based on last update date.
    Updated recently (last 6 months) = 0 risk.
    Updated 6-12 months ago = 20 risk.
    Updated 1-2 years ago = 50 risk.
    Updated >2 years ago = 100 risk.
    If unavailable = 30 risk.
    """
    if not last_update_str:
        return 30.0 # Default medium-low risk for unknown update cycle
    
    current_year = 2026 # From system state
    current_month = 7

    # Try to extract year from string
    match = re.search(r'\b(20\d{2})\b', last_update_str)
    if not match:
        return 30.0

    update_year = int(match.group(1))
    
    # Very basic approximation
    years_diff = current_year - update_year
    
    if years_diff < 0:
        return 0.0
    elif years_diff == 0:
        # Check month if possible (e.g. "June 2026")
        # For simplicity, if current year, it's 0 risk
        return 0.0
    elif years_diff == 1:
        return 30.0
    elif years_diff == 2:
        return 60.0
    else:
        return 100.0

def calculate_risk_scores(
    permissions: List[Dict[str, Any]], # List of dict: {name, type, risk_weight}
    findings: List[Dict[str, Any]],    # List of dict: {category, rule_id, severity}
    reputation: Optional[Dict[str, Any]] # Dict from fetch_cws_reputation
) -> Dict[str, Any]:
    """
    Evaluates sub-scores and aggregates them into total_score (0-100).
    """
    # 1. Permission Score (30% weight)
    # Sum permission weights, cap at 100
    perm_sum = sum(p.get("risk_weight", 0) for p in permissions)
    permission_score = min(100.0, float(perm_sum))

    # 2. Code Score (30% weight)
    # Map finding severities to weights
    severity_map = {
        "Critical": 50,
        "High": 35,
        "Medium": 15,
        "Low": 5
    }
    code_sum = sum(severity_map.get(f.get("severity", "Low"), 5) for f in findings)
    code_score = min(100.0, float(code_sum))

    # 3. Privacy Score (15% weight)
    # Focuses on tracking domains, host permissions, and exfiltration patterns
    privacy_sum = 0
    
    # Broad host permissions (e.g. <all_urls> or wildcards)
    has_broad_hosts = any(
        p.get("type") == "host" and (p.get("permission_name") == "<all_urls>" or "*://" in p.get("permission_name"))
        for p in permissions
    )
    if has_broad_hosts:
        privacy_sum += 40
        
    # Exfiltration findings
    has_exfil = any(
        f.get("rule_id") in ["cookie_exfiltration_pattern", "history_exfiltration_pattern"]
        for f in findings
    )
    if has_exfil:
        privacy_sum += 50

    # Analytics domains findings
    has_trackers = any(f.get("rule_id") == "analytics_trackers" for f in findings)
    if has_trackers:
        privacy_sum += 20

    # Clipboard interception findings
    has_clipboard = any(f.get("rule_id") == "clipboard_interception" for f in findings)
    if has_clipboard:
        privacy_sum += 20

    privacy_score = min(100.0, float(privacy_sum))

    # 4. Reputation Score (15% weight)
    # Combines store rating, install count, developer status
    if reputation and reputation.get("fetched_successfully", False):
        # Rating: 5.0 rating -> 0 risk; 1.0 rating -> 100 risk
        rating = reputation.get("store_rating", 0.0)
        rating_risk = (5.0 - rating) * 20.0 if rating > 0 else 50.0 # Default 50 if no rating yet
        
        # Installs
        installs_count = parse_install_count(reputation.get("install_count", "0"))
        if installs_count >= 100000:   # 100k+
            install_risk = 0.0
        elif installs_count >= 10000:  # 10k+
            install_risk = 20.0
        elif installs_count >= 1000:   # 1k+
            install_risk = 40.0
        elif installs_count >= 100:    # 100+
            install_risk = 70.0
        else:                          # <100
            install_risk = 90.0
            
        # Developer verified status
        dev_verified = reputation.get("developer_verified", False)
        dev_risk = 0.0 if dev_verified else 30.0
        
        # Average of factors
        reputation_score = min(100.0, (rating_risk + install_risk + dev_risk) / 3.0)
    else:
        # Default weight for missing reputation
        reputation_score = 0.0

    # 5. Maintenance Score (10% weight)
    if reputation and reputation.get("fetched_successfully", False):
        maintenance_score = calculate_maintenance_score(reputation.get("last_store_update"))
    else:
        maintenance_score = 30.0

    # Combined Weighted Score
    # Adjust weights if reputation is unavailable (weight redistributed to permission + code)
    if not reputation or not reputation.get("fetched_successfully", False):
        # Permissions (40%), Code (40%), Privacy (20%)
        total_score = (
            (permission_score * 0.40) +
            (code_score       * 0.40) +
            (privacy_score    * 0.20)
        )
    else:
        total_score = (
            (permission_score  * 0.30) +
            (code_score        * 0.30) +
            (privacy_score     * 0.15) +
            (reputation_score  * 0.15) +
            (maintenance_score * 0.10)
        )

    total_score = round(min(100.0, max(0.0, total_score)), 1)

    # Classifications
    if total_score <= 20:
        classification = "Safe"
    elif total_score <= 40:
        classification = "Low"
    elif total_score <= 60:
        classification = "Medium"
    elif total_score <= 80:
        classification = "High"
    else:
        classification = "Critical"

    return {
        "permission_score": round(permission_score, 1),
        "code_score": round(code_score, 1),
        "privacy_score": round(privacy_score, 1),
        "reputation_score": round(reputation_score, 1),
        "maintenance_score": round(maintenance_score, 1),
        "total_score": total_score,
        "classification": classification
    }
