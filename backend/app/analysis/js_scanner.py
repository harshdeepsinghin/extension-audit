import os
import re
import json
import zipfile
from typing import List, Dict, Any
from app.config import settings

class JSScanner:
    def __init__(self, rules_path: str = None):
        self.rules_path = rules_path or settings.RULES_PATH
        self.rules = self._load_rules()

    def _load_rules(self) -> List[Dict[str, Any]]:
        """Loads static scan rules from rules.json."""
        try:
            with open(self.rules_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"Warning: Failed to load rules from {self.rules_path}: {e}")
            return []

    def scan_directory(self, directory_path: str) -> List[Dict[str, Any]]:
        """
        Iterates over all files in the directory. Scans JS files and manifest files.
        Returns a list of findings.
        """
        findings = []
        for root, _, files in os.walk(directory_path):
            for file in files:
                file_path = os.path.join(root, file)
                rel_path = os.path.relpath(file_path, directory_path)
                
                # Check for JS/TS files
                if file.endswith((".js", ".jsx", ".ts", ".tsx")):
                    findings.extend(self.scan_file(file_path, rel_path))
        return findings

    def scan_file(self, file_path: str, relative_path: str) -> List[Dict[str, Any]]:
        """
        Scans a single JS file against the regex rules.
        """
        file_findings = []
        try:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
        except Exception as e:
            # Return a warning finding if we cannot read the file
            return [{
                "category": "code",
                "rule_id": "file_read_error",
                "severity": "Low",
                "file_path": relative_path,
                "line_number": 1,
                "snippet": "",
                "description": f"Failed to read file for analysis: {str(e)}"
            }]

        # Check for minification (heuristic: average line length > 150 or longest line > 1000)
        lines = content.splitlines()
        if lines:
            max_line_len = max(len(line) for line in lines)
            avg_line_len = sum(len(line) for line in lines) / len(lines)
            if max_line_len > 1000 or avg_line_len > 150:
                file_findings.append({
                    "category": "code",
                    "rule_id": "minified_or_obfuscated_code",
                    "severity": "Low",
                    "file_path": relative_path,
                    "line_number": 1,
                    "snippet": f"File is minified (longest line: {max_line_len} chars, avg line: {avg_line_len:.1f} chars)",
                    "description": "High density minified or packed code. Harder to statically audit and could hide malicious payloads."
                })

        # Run each rule
        for rule in self.rules:
            # Co-occurrence rules (e.g. "chrome.cookies" + a network call anywhere in the
            # same file) are expressed as two independent, cheap substring-style regexes
            # rather than a single "A[\s\S]*?B|B[\s\S]*?A" pattern. That combined form is
            # effectively unbounded backtracking on multi-megabyte minified bundles (a single
            # non-matching file could take several seconds per rule), so we check both anchors
            # separately, each a fast single linear-time pass over the file.
            primary_pattern = rule.get("primary_pattern")
            co_pattern = rule.get("co_occurs_with")
            if primary_pattern and co_pattern:
                try:
                    primary_regex = re.compile(primary_pattern, re.IGNORECASE)
                    co_regex = re.compile(co_pattern, re.IGNORECASE)
                except Exception as e:
                    print(f"Error compiling regex for rule {rule.get('rule_id')}: {e}")
                    continue

                match = primary_regex.search(content)
                if match and co_regex.search(content):
                    start_char = match.start()
                    line_no = content[:start_char].count("\n") + 1
                    snippet_start = max(0, start_char - 40)
                    snippet_end = min(len(content), match.end() + 40)
                    snippet = content[snippet_start:snippet_end].replace("\n", " ").strip()
                    if len(snippet) > 120:
                        snippet = snippet[:117] + "..."

                    file_findings.append({
                        "category": rule.get("category", "code"),
                        "rule_id": rule.get("rule_id"),
                        "severity": rule.get("severity", "Medium"),
                        "file_path": relative_path,
                        "line_number": line_no,
                        "snippet": snippet,
                        "description": rule.get("description", "")
                    })
                continue

            pattern_str = rule.get("pattern")
            if not pattern_str:
                continue

            try:
                # Compile regex with ignorecase and dotall to handle multi-line checks
                regex = re.compile(pattern_str, re.IGNORECASE)
            except Exception as e:
                print(f"Error compiling regex for rule {rule.get('rule_id')}: {e}")
                continue

            # Determine scan method: whole file or line-by-line
            # If the regex uses [\s\S]*?, it is a file-level cross-line match
            is_file_level = "[\\s\\S]*?" in pattern_str or "[\\s\\S]*" in pattern_str

            if is_file_level:
                # Whole-content cross-line patterns can backtrack pathologically on large
                # minified bundles. Skip them past a safe size rather than risk a multi-second
                # (or worse) stall on a single file; line-scan rules are unaffected.
                if len(content) > 1_000_000:
                    continue
                # Whole file scan
                match = regex.search(content)
                if match:
                    # Find approximate line number
                    start_char = match.start()
                    line_no = content[:start_char].count("\n") + 1
                    
                    # Extract a preview snippet
                    snippet_start = max(0, start_char - 40)
                    snippet_end = min(len(content), match.end() + 40)
                    snippet = content[snippet_start:snippet_end].replace("\n", " ").strip()
                    if len(snippet) > 120:
                        snippet = snippet[:117] + "..."
                    
                    file_findings.append({
                        "category": rule.get("category", "code"),
                        "rule_id": rule.get("rule_id"),
                        "severity": rule.get("severity", "Medium"),
                        "file_path": relative_path,
                        "line_number": line_no,
                        "snippet": snippet,
                        "description": rule.get("description", "")
                    })
            else:
                # Line-by-line scan (better performance and precision for simple patterns)
                for idx, line in enumerate(lines):
                    # Skip extremely long lines to prevent regex engine backtracking issues
                    if len(line) > 5000:
                        continue
                    
                    match = regex.search(line)
                    if match:
                        snippet = line.strip()
                        if len(snippet) > 120:
                            snippet = snippet[:117] + "..."
                        
                        file_findings.append({
                            "category": rule.get("category", "code"),
                            "rule_id": rule.get("rule_id"),
                            "severity": rule.get("severity", "Medium"),
                            "file_path": relative_path,
                            "line_number": idx + 1,
                            "snippet": snippet,
                            "description": rule.get("description", "")
                        })
                        # Limit to max 15 findings of the same type per file to prevent noise
                        if len([f for f in file_findings if f["rule_id"] == rule.get("rule_id")]) >= 15:
                            break

        return file_findings

def extract_crx_or_zip(file_path: str, extract_to: str) -> bool:
    """
    Unpacks a CRX or ZIP file to the target folder.
    CRX files have a custom header (magic string + public key + signature).
    This function detects the CRX header and strips it before unzipping.
    """
    try:
        os.makedirs(extract_to, exist_ok=True)
        with open(file_path, "rb") as f:
            header = f.read(16)
            
            # Check if it has a CRX header (starts with Cr24 magic)
            if header.startswith(b"Cr24"):
                # Read version
                version = int.from_bytes(header[4:8], "little")
                # Strip CRX header depending on version
                if version == 2:
                    pubkey_len = int.from_bytes(header[8:12], "little")
                    sig_len = int.from_bytes(header[12:16], "little")
                    f.seek(16 + pubkey_len + sig_len)
                elif version == 3:
                    # CRX3 has a different format (Header is a protobuf message)
                    header_len = int.from_bytes(header[8:12], "little")
                    f.seek(12 + header_len)
                else:
                    # If we don't recognize it, just seek back to start and try to unzip
                    f.seek(0)
            else:
                # Regular zip
                f.seek(0)
            
            # Now extract what remains as a zip file
            with zipfile.ZipFile(f) as zip_ref:
                zip_ref.extractall(extract_to)
        return True
    except Exception as e:
        print(f"Error extracting extension package: {e}")
        # Try a direct unzip if header stripping failed
        try:
            with zipfile.ZipFile(file_path) as zip_ref:
                zip_ref.extractall(extract_to)
            return True
        except Exception as err:
            print(f"Fallback unzip failed: {err}")
            return False
