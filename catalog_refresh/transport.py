"""Optional rendered public-brochure transport, only for explicitly approved URLs.
Never sign in, solve verification, or inspect booking/availability endpoints."""
from urllib.parse import urlparse

class BrowserBrochureError(ValueError):
    def __init__(self,reason,transient=False):
        super().__init__(reason);self.reason=reason;self.transient=transient

def origin(url):
    p=urlparse(url)
    return f"{p.scheme}://{p.netloc}"

def request_allowed(url,method,resource,navigation,document,asset_origins,public_api_urls):
    if method not in ("GET","HEAD"):return False
    p=urlparse(url)
    if p.scheme!="https" or p.username or p.password:return False
    if navigation or resource=="document":return url==document
    if resource in ("fetch","xhr"):return url in public_api_urls
    # Only approved same-origin or named asset hosts, no other resource types.
    return resource in ("script","stylesheet","font","image") and origin(url) in set(asset_origins)|{origin(document)}

def render_public_brochure(url,rule):
    if rule.get("transport")!="browser" or rule.get("automatic_access") is not True or not rule.get("access_evidence"):
        raise ValueError("Browser transport requires a specific approved public brochure")
    selector=rule.get("ready_selector")
    if not isinstance(selector,str) or not selector.strip():raise ValueError("A room brochure readiness selector is required")
    try:from playwright.sync_api import sync_playwright
    except ImportError:raise ValueError("Browser renderer dependency absent; leave source paused")
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True)
            context=browser.new_context(service_workers="block",accept_downloads=False)
            try:
                page=context.new_page()
                def route_handler(route):
                    req=route.request
                    if request_allowed(req.url,req.method,req.resource_type,req.is_navigation_request(),url,rule.get("asset_origins",[]),rule.get("public_api_urls",[])):
                        # Do not let an approved origin redirect the fetch to an unapproved source.
                        fetched=route.fetch(max_redirects=0,timeout=12000)
                        if 300<=fetched.status<400:route.abort()
                        else:route.fulfill(response=fetched)
                    else:route.abort()
                page.route("**/*",route_handler)
                response=page.goto(url,wait_until="domcontentloaded",timeout=15000)
                if response is None:raise BrowserBrochureError("browser_document_missing",True)
                if response.status>=400:
                    try:body=page.locator("body").inner_text(timeout=3000).lower()
                    except Exception:body=""
                    if any(x in body for x in ("verify you are human","access denied","captcha challenge","too many requests","just a moment")):
                        raise BrowserBrochureError("visible_verification")
                    raise BrowserBrochureError("http_"+str(response.status),response.status in (408,500,502,503,504))
                if page.url!=url:raise ValueError("Browser navigation left approved URL")
                # No interaction with page or challenge. If room cards never render, report failure.
                page.locator(selector).first.wait_for(state="visible",timeout=10000)
                text=page.locator("body").inner_text(timeout=5000).lower()
                if any(x in text for x in ("verify you are human","access denied","captcha challenge","too many requests","just a moment")):
                    raise ValueError("Visible verification: leave source paused")
                html=page.content()
                if len(html.encode("utf-8"))>2_000_000:raise ValueError("Rendered brochure too large")
                return html
            finally:context.close();browser.close()
    except BrowserBrochureError:raise
    except Exception as e:
        detail=str(e).lower()
        if any(x in detail for x in ("verification","restriction","access denied","captcha","approved url")):
            raise BrowserBrochureError("visible_verification") from e
        if type(e).__name__=="TimeoutError" or any(s in detail for s in ("err_connection","err_name_not_resolved","err_internet_disconnected","err_timed_out")):
            raise BrowserBrochureError("browser_timeout_or_network",True) from e
        raise ValueError("Browser brochure not confirmed: "+str(e)[:150]) from e
