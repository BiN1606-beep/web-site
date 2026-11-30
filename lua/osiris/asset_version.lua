-- The version stamp on the page's scripts and styles.
--
-- index.html links them as /js/main.js and /css/base.css. When nginx sends
-- the page it adds ?v=<stamp> to each of those addresses (sub_filter in
-- nginx.conf), and a script or style asked for with a stamp may be kept by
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

return M
