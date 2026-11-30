-- The version stamp on the page's scripts and styles.
--
-- index.html links them as /js/main.js and /css/base.css. When nginx sends
-- the page it adds ?v=<stamp> to each of those addresses (stamp_page below,
-- called from "location /" in nginx.conf), and a script or style asked for with a stamp may be kept by
-- the browser for a year without asking again. Without the stamp the
-- phone checked all ~57 files with the server every time the app opened.
--
-- deploy.sh writes the stamp (the git commit it deployed) to
-- lua/asset_version.txt just before it reloads OpenResty, so every deploy
-- gets new addresses and nobody keeps old scripts. Without the file (on
-- your own computer, tests/dev_server.sh) the stamp is empty and the files
-- are checked on every load, as before.

local M = {}

local stamp

function M.get()
    if stamp == nil then
        stamp = ""
        local file = io.open("/opt/mysite/lua/asset_version.txt", "r")
        if file then
            local text = file:read("*l") or ""
            file:close()
            -- Only a git commit id (hex), so nothing odd ends up in the page.
            if text:match("^%x+$") and #text <= 40 then
                stamp = text
            end
        end
    end
    return stamp
end

local function is_page()
    local uri = ngx.var.uri
    return uri == "/" or uri:sub(-5) == ".html"
end

-- access phase: a page is always sent in full (never "304 Not Modified"),
-- so the browser never keeps a page with old stamps.
function M.no_revalidate()
    if M.get() ~= "" and is_page() then
        ngx.req.clear_header("If-Modified-Since")
        ngx.req.clear_header("If-None-Match")
    end
end

-- header phase: the stamped page is a little longer than the file, and it
-- gets no dates, so browsers don't keep it either.
function M.page_headers()
    local content_type = ngx.header.content_type or ""
    if M.get() ~= "" and content_type:find("text/html", 1, true) then
        ngx.ctx.stamp_page = true
        ngx.header.content_length = nil
        ngx.header.last_modified = nil
        ngx.header.etag = nil
    end
end

-- body phase: collects the page (it can arrive in pieces) and adds the
-- stamp to every '.js"></script>' and '.css">' before sending it on.
function M.stamp_page()
    if not ngx.ctx.stamp_page then
        return
    end
    local pieces = ngx.ctx.page_pieces or {}
    ngx.ctx.page_pieces = pieces
    pieces[#pieces + 1] = ngx.arg[1]
    if not ngx.arg[2] then
        ngx.arg[1] = nil
        return
    end
    local version = M.get()
    local page = table.concat(pieces)
    page = page:gsub('%.js"></script>', '.js?v=' .. version .. '"></script>')
    page = page:gsub('%.css">', '.css?v=' .. version .. '">')
    ngx.arg[1] = page
end

return M
