import json
from typing import Dict, List, Tuple, Any

# Map permission names to their risk weights
PERMISSION_RISK_MAP = {
    # Low Risk (5)
    "storage": 5,
    "alarms": 5,
    "notifications": 5,
    "activeTab": 5,
    "contextMenus": 5,
    "unlimitedStorage": 5,
    "idle": 5,
    "declarativeContent": 5,
    "favicon": 5,
    "sidePanel": 5,

    # Medium Risk (15)
    "tabs": 15,
    "bookmarks": 15,
    "downloads": 15,
    "geolocation": 15,
    "topSites": 15,
    "sessions": 15,

    # High Risk (30)
    "cookies": 30,
    "history": 30,
    "clipboardRead": 30,
    "clipboardWrite": 30,
    "management": 30,
    "scripting": 30,
    "privacy": 30,
    "webNavigation": 30,

    # Critical Risk (50)
    "webRequest": 50,
    "webRequestBlocking": 50,
    "debugger": 50,
    "proxy": 50,
    "nativeMessaging": 50,
    "declarativeNetRequest": 50,
    "declarativeNetRequestFeedback": 50,
}

def clean_host_permission(host: str) -> str:
    """Helper to categorize host permissions."""
    return host.strip()

def parse_manifest_data(manifest_str: str) -> Dict[str, Any]:
    """
    Parses manifest.json string and extracts metadata, permissions, MV version.
    Returns a dict with parsed values.
    """
    try:
        data = json.loads(manifest_str)
    except Exception as e:
        raise ValueError(f"Invalid JSON format for manifest: {str(e)}")

    name = data.get("name", "Unknown Extension")
    version = data.get("version", "0.0.1")
    manifest_version = data.get("manifest_version", 2)
    author = data.get("author", data.get("developer"))
    if isinstance(author, dict):
        developer = author.get("name") or author.get("email") or "Unknown Developer"
    elif isinstance(author, str) and author:
        developer = author
    else:
        developer = "Unknown Developer"

    permissions_raw = data.get("permissions", [])
    optional_permissions_raw = data.get("optional_permissions", [])
    optional_host_permissions_raw = data.get("optional_host_permissions", [])
    host_permissions_raw = data.get("host_permissions", [])

    # Manifest V3 separates host permissions into host_permissions, MV2 includes them in permissions
    all_permissions = []
    host_permissions = []
    
    # Process regular permissions list
    for p in permissions_raw:
        if isinstance(p, str):
            if "://" in p or p.startswith("<all_urls>"):
                host_permissions.append(clean_host_permission(p))
            else:
                all_permissions.append(p)

    # Process host permissions list (MV3)
    for hp in host_permissions_raw:
        if isinstance(hp, str):
            host_permissions.append(clean_host_permission(hp))

    # Process optional permissions (MV3 separates optional_host_permissions)
    optional_permissions = []
    for op in list(optional_permissions_raw) + list(optional_host_permissions_raw):
        if isinstance(op, str):
            if "://" in op or op.startswith("<all_urls>"):
                host_permissions.append(clean_host_permission(op))
            else:
                optional_permissions.append(op)

    # Dedup
    all_permissions = sorted(list(set(all_permissions)))
    host_permissions = sorted(list(set(host_permissions)))
    optional_permissions = sorted(list(set(optional_permissions)))

    background_scripts = []
    bg = data.get("background", {})
    if isinstance(bg, dict):
        if "scripts" in bg:
            background_scripts.extend(bg["scripts"])
        elif "service_worker" in bg:
            background_scripts.append(bg["service_worker"])
        elif "page" in bg:
            background_scripts.append(bg["page"])

    content_scripts = []
    cs_list = data.get("content_scripts", [])
    if isinstance(cs_list, list):
        for cs in cs_list:
            if isinstance(cs, dict) and "js" in cs:
                content_scripts.extend(cs["js"])
    content_scripts = sorted(list(set(content_scripts)))

    return {
        "name": name,
        "version": version,
        "manifest_version": manifest_version,
        "developer": developer,
        "permissions": all_permissions,
        "host_permissions": host_permissions,
        "optional_permissions": optional_permissions,
        "background_scripts": background_scripts,
        "content_scripts": content_scripts,
        "raw_json": data
    }

def get_permission_risk(permission_name: str) -> int:
    """Returns the risk weight of a permission (0-50)."""
    # Host permissions (e.g. <all_urls> or *://*) are evaluated separately or mapped to 30 (High)
    if "://" in permission_name or permission_name.startswith("<all_urls>"):
        return 30 # Default high for broad host access
    
    return PERMISSION_RISK_MAP.get(permission_name, 0)
