import re
import html
import logging
import time
from flask import Flask, jsonify, render_template, request
import requests
import feedparser

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for parsed updates
_cache = {
    "updates": [],
    "last_updated": None
}

def strip_html_tags(text):
    """Remove HTML tags and decode HTML entities."""
    clean = re.compile('<.*?>')
    cleaned = re.sub(clean, '', text)
    return html.unescape(cleaned)

def parse_summary(summary_html):
    """
    Parses the entry summary HTML and splits it into individual updates based on <h3> tags.
    Returns a list of dictionaries, each containing the update type and its HTML content.
    """
    # Split the HTML by <h3>...</h3> tags, retaining the tags in the split list
    parts = re.split(r'(<h3>.*?</h3>)', summary_html)
    
    updates = []
    current_type = "Update"
    current_content = ""
    
    for part in parts:
        if not part:
            continue
        # Check if this part is a header tag
        if part.startswith('<h3>') and part.endswith('</h3>'):
            # Save the previous update if it has content
            if current_content.strip():
                updates.append({
                    "type": current_type,
                    "content": current_content.strip()
                })
            # Start a new update section
            current_type = part.replace('<h3>', '').replace('</h3>', '').strip()
            current_content = ""
        else:
            current_content += part
            
    # Append the last update section
    if current_content.strip():
        updates.append({
            "type": current_type,
            "content": current_content.strip()
        })
        
    return updates

def generate_tweet_text(date, update_type, content, link):
    """
    Generates a tweet snippet.
    Available space = 280 - len(prefix) - 23 (for link) - 4 (margin)
    """
    plain_text = strip_html_tags(content).strip()
    # Normalize multiple whitespace characters to a single space
    plain_text = re.sub(r'\s+', ' ', plain_text)
    
    prefix = f"BigQuery Update ({date}): [{update_type}] - "
    # Twitter link length is fixed at 23 characters
    available_chars = 280 - len(prefix) - 23 - 4
    
    if len(plain_text) > available_chars:
        # Truncate and add ellipsis
        truncated = plain_text[:available_chars]
        last_space = truncated.rfind(' ')
        if last_space > available_chars * 0.7:
            truncated = truncated[:last_space]
        plain_text = truncated + "..."
        
    return f"{prefix}{plain_text} {link}"

def fetch_and_parse_feed():
    """Fetches the XML feed and parses it into individual updates."""
    try:
        logging.info(f"Fetching feed from {FEED_URL}")
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
        
        # Parse feed from string content to avoid requests-based parser issues
        feed = feedparser.parse(response.content)
        
        all_updates = []
        update_counter = 0
        
        for entry in feed.entries:
            date_str = getattr(entry, 'title', 'Unknown Date')
            link = getattr(entry, 'link', 'https://cloud.google.com/bigquery/docs/release-notes')
            published = getattr(entry, 'published', getattr(entry, 'updated', ''))
            summary_html = getattr(entry, 'summary', '')
            
            # Split this entry summary into separate updates
            entry_updates = parse_summary(summary_html)
            
            for update in entry_updates:
                u_type = update["type"]
                u_content = update["content"]
                
                # Generate unique ID for selecting/referencing
                update_id = f"bq-update-{update_counter}"
                update_counter += 1
                
                # Pre-generate the tweet text for ease of frontend consumption
                tweet_text = generate_tweet_text(date_str, u_type, u_content, link)
                
                all_updates.append({
                    "id": update_id,
                    "date": date_str,
                    "link": link,
                    "published": published,
                    "type": u_type,
                    "content": u_content,
                    "plain_text": strip_html_tags(u_content).strip(),
                    "tweet_text": tweet_text
                })
                
        logging.info(f"Successfully parsed {len(all_updates)} individual updates from {len(feed.entries)} feed entries.")
        _cache["updates"] = all_updates
        _cache["last_updated"] = time.time()
        return all_updates, None
        
    except Exception as e:
        logging.error(f"Error fetching or parsing feed: {e}")
        return _cache["updates"], str(e)

# Initialize cache on startup
fetch_and_parse_feed()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/updates')
def get_updates():
    # Force refresh if query param is set
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    error = None
    if force_refresh or not _cache["updates"]:
        updates, error = fetch_and_parse_feed()
    else:
        updates = _cache["updates"]
        
    return jsonify({
        "updates": updates,
        "last_updated": _cache["last_updated"],
        "error": error
    })

if __name__ == '__main__':
    # Run the server on port 5000
    app.run(host='0.0.0.0', port=5000, debug=True)
