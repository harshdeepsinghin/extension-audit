import os
import re
import json
import httpx
from bs4 import BeautifulSoup
from datetime import datetime
from typing import Dict, Any, Optional

USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

async def download_crx_from_cws(extension_id: str, dest_path: str) -> bool:
    """
    Downloads the CRX package from the official Chrome Web Store update servers.
    Saves it to dest_path.
    """
    # Standard URL for downloading extension CRX packages
    url = f"https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3&prodversion=120.0.0.0&x=id%3D{extension_id}%26installsource%3Dondemand%26uc"

    
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=30.0) as client:
            headers = {"User-Agent": USER_AGENT}
            response = await client.get(url, headers=headers)
            if response.status_code == 200:
                os.makedirs(os.path.dirname(dest_path), exist_ok=True)
                with open(dest_path, "wb") as f:
                    f.write(response.content)
                return True
            else:
                print(f"Failed to download CRX for {extension_id}. Status: {response.status_code}")
                return False
    except Exception as e:
        print(f"Error downloading CRX for {extension_id}: {e}")
        return False

async def fetch_cws_reputation(extension_id: str) -> Dict[str, Any]:
    """
    Scrapes the public listing of a Chrome Web Store extension.
    Uses JSON-LD schema scraping as the primary method, with HTML parsing fallbacks.
    Never raises an error: if scraping fails, returns default/missing fields.
    """
    url = f"https://chromewebstore.google.com/detail/{extension_id}"
    result = {
        "name": None,
        "developer": None,
        "store_rating": 0.0,
        "install_count": "0",
        "last_store_update": None,
        "developer_verified": False,
        "privacy_policy_url": None,
        "logo_url": None,
        "store_url": url,
        "fetched_successfully": False
    }

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=15.0) as client:
            headers = {"User-Agent": USER_AGENT}
            response = await client.get(url, headers=headers)
            
            if response.status_code != 200:
                print(f"Failed to fetch CWS page for {extension_id}. Status code: {response.status_code}")
                return result
            
            html_content = response.text
            soup = BeautifulSoup(html_content, "html.parser")
            result["fetched_successfully"] = True
            
            # --- Method 1: Schema.org JSON-LD ---
            schema_script = soup.find("script", type="application/ld+json")
            if schema_script:
                try:
                    schema_data = json.loads(schema_script.string)
                    if isinstance(schema_data, dict):
                        result["name"] = schema_data.get("name")
                        result["logo_url"] = schema_data.get("image")
                        
                        # Ratings
                        agg_rating = schema_data.get("aggregateRating", {})
                        if isinstance(agg_rating, dict):
                            result["store_rating"] = float(agg_rating.get("ratingValue", 0.0))
                            
                        # Installs
                        interaction = schema_data.get("interactionCount")
                        if interaction and "UserDownloads" in interaction:
                            result["install_count"] = interaction.replace("UserDownloads:", "").strip()
                            
                        # Developer name
                        author = schema_data.get("author", {})
                        if isinstance(author, dict):
                            result["developer"] = author.get("name")
                except Exception as ex:
                    print(f"JSON-LD parsing failed for {extension_id}: {ex}")

            # --- Method 2: HTML Meta Tags & BeautifulSoup Fallbacks ---
            # Fallback for Name
            if not result["name"]:
                title_tag = soup.find("title")
                if title_tag:
                    # e.g. "uBlock Origin - Chrome Web Store"
                    title_text = title_tag.get_text()
                    if " - Chrome Web Store" in title_text:
                        result["name"] = title_text.split(" - Chrome Web Store")[0].strip()
                    else:
                        result["name"] = title_text.strip()
            
            # Fallback for Developer
            if not result["developer"] or result["developer"] == "Unknown Developer":
                dev_match = re.search(r'Offered by</div>\s*<div>([^<]+)</div>', html_content, re.IGNORECASE)
                if dev_match:
                    result["developer"] = dev_match.group(1).strip()
                else:
                    # Alternative: look for the string in BeautifulSoup
                    offered_by_div = soup.find(string=re.compile(r'Offered by', re.I))
                    if offered_by_div:
                        parent_div = offered_by_div.parent
                        sibling_div = parent_div.find_next_sibling("div") if parent_div else None
                        if sibling_div:
                            result["developer"] = sibling_div.get_text(strip=True)

            # Fallback for Store Rating
            if not result["store_rating"] or result["store_rating"] == 0.0:
                rating_match1 = re.search(r'<span class="Vq0ZA">([\d\.]+)</span>', html_content)
                if rating_match1:
                    try:
                        result["store_rating"] = float(rating_match1.group(1).strip())
                    except ValueError:
                        pass
                else:
                    rating_match2 = re.search(r'aria-label="([\d\.]+)\s*out of 5 stars"', html_content)
                    if rating_match2:
                        try:
                            result["store_rating"] = float(rating_match2.group(1).strip())
                        except ValueError:
                            pass
            
            # Fallback for Install Count
            if result["install_count"] == "0" or not result["install_count"]:
                # Try search for text resembling user numbers e.g. "1,000,000+ users" or meta tags
                meta_interaction = soup.find("meta", itemprop="interactionCount")
                if meta_interaction:
                    val = meta_interaction.get("content", "")
                    if "UserDownloads" in val:
                        result["install_count"] = val.replace("UserDownloads:", "").strip()
                else:
                    # Let's search inside the HTML text
                    user_matches = re.findall(r'([\d,]+\+?)\s*(?:users|users|installs|downloads)', html_content, re.IGNORECASE)
                    if user_matches:
                        result["install_count"] = user_matches[0]

            # Privacy Policy URL
            # Look for <a> tags with privacy policy URL
            privacy_links = soup.find_all("a", href=True)
            for link in privacy_links:
                href = link["href"]
                if "privacy" in href or "privacy-policy" in href:
                    if href.startswith("http"):
                        result["privacy_policy_url"] = href
                        break

            # Developer Verification Badge
            # Chrome Web Store displays "Verified developer", "Established developer", "Established publisher", etc.
            if any(term in html_content for term in ["Verified developer", "established-featured-ratings", "Established publisher", "Established developer"]):
                result["developer_verified"] = True
            elif "verified-developer" in html_content.lower() or "verified_developer" in html_content.lower():
                result["developer_verified"] = True

            # Last Updated
            # CWS contains text like "Updated: June 15, 2026" or "Last updated: August 2025"
            updated_matches = re.findall(r'(?:Updated|Last updated|Modified):\s*([a-zA-Z]+\s+\d{1,2},\s+\d{4}|[a-zA-Z]+\s+\d{4})', html_content, re.IGNORECASE)
            if updated_matches:
                result["last_store_update"] = updated_matches[0].strip()

            # Logo/Icon URL
            if not result.get("logo_url"):
                og_image = soup.find("meta", property="og:image")
                if og_image:
                    result["logo_url"] = og_image.get("content")
                if not result.get("logo_url"):
                    twitter_image = soup.find("meta", name="twitter:image")
                    if twitter_image:
                        result["logo_url"] = twitter_image.get("content")
            else:
                # Secondary search in soup for typical date strings
                date_pattern = re.compile(r'\b[A-Z][a-z]+ \d{1,2}, \d{4}\b')
                dates_found = date_pattern.findall(html_content)
                if dates_found:
                    # Typically the first date matching this format in the page is the update date
                    result["last_store_update"] = dates_found[0]

    except Exception as e:
        print(f"Error scraping CWS reputation for {extension_id}: {e}")
        
    return result
