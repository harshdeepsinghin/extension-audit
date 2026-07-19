from typing import Dict, Any, Optional

def get_recommendation(
    classification: str,
    total_score: float,
    has_permission_creep: bool = False,
    reputation: Optional[Dict[str, Any]] = None
) -> str:
    """
    Returns action recommendation (Allow, Monitor, Restrict / Ask User, Uninstall, Block Enterprise-wide, Re-review immediately).
    """
    if has_permission_creep:
        return "Re-review immediately"

    if classification == "Safe" or classification == "Low":
        return "Allow"
    elif classification == "Medium":
        return "Monitor"
    elif classification == "High":
        # Check if reputation is good (rating >= 3.5 and installs >= 10,000)
        reputation_ok = False
        if reputation and reputation.get("fetched_successfully", False):
            try:
                rating = float(reputation.get("store_rating", 0.0))
                installs_str = reputation.get("install_count", "0").replace(",", "").replace("+", "").strip().lower()
                
                # Simple parser helper
                installs = 0
                if 'k' in installs_str:
                    installs = int(float(installs_str.replace('k', '')) * 1000)
                elif 'm' in installs_str:
                    installs = int(float(installs_str.replace('m', '')) * 1000000)
                else:
                    installs = int(installs_str)
                
                if rating >= 3.5 and installs >= 10000:
                    reputation_ok = True
            except (ValueError, TypeError):
                pass
        
        if reputation_ok:
            return "Restrict / Ask User"
        else:
            return "Uninstall"
    elif classification == "Critical":
        return "Block Enterprise-wide"
    
    return "Monitor"

def get_recommendation_explanation(
    recommendation: str,
    classification: str,
    has_permission_creep: bool = False
) -> str:
    """
    Returns an explanatory description for the recommended action.
    """
    if has_permission_creep:
        return "This extension was updated with new permissions that were not present in previous scans. The change needs immediate manual audit by the security team."
        
    if recommendation == "Allow":
        return "The extension has low-risk permission requests and no critical static code findings. It is cleared for general organization use."
    elif recommendation == "Monitor":
        return "The extension asks for moderate permissions or has minor code anomalies. Keep it allowed but monitor for future permission escalations."
    elif recommendation == "Restrict / Ask User":
        return "The extension has elevated risk but a high install base and good public reputation. We recommend restricting its scope or requiring user justification."
    elif recommendation == "Uninstall":
        return "The extension has a high risk score combined with poor store reputation, low install numbers, or an unverified developer. Recommend immediate removal."
    elif recommendation == "Block Enterprise-wide":
        return "CRITICAL RISK: The extension contains severe security risks (such as cryptominers, remote script injection, or credential harvesting). Block globally across all browsers."
        
    return "Action is recommended based on overall security risk parameters."
