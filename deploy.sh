#!/usr/bin/env bash

set -e

REPO="/opt/mysite"
BRANCH="main"
OPENRESTY="/usr/local/openresty/bin/openresty"

echo "Starting deployment..."

# Load database credentials for migrations when they are stored server-side.
if [[ -f /etc/mysite/deploy.env ]]; then
    set -a
    . /etc/mysite/deploy.env
    set +a
fi

: "${PGHOST:?PGHOST must be set for deployment}"
: "${PGDATABASE:?PGDATABASE must be set for deployment}"
: "${PGUSER:?PGUSER must be set for deployment}"
: "${PGPASSWORD:?PGPASSWORD must be set for deployment}"

if [[ -n "${DEBUG_MENU_EMAIL:-}" ]]; then
    IFS=',' read -r -a debug_emails <<< "$DEBUG_MENU_EMAIL"
    for debug_email in "${debug_emails[@]}"; do
        if [[ ! "$debug_email" =~ ^[[:space:]]*[^[:space:]@,]+@[^[:space:]@,]+\.[^[:space:]@,]+[[:space:]]*$ ]]; then
            echo "Every address in DEBUG_MENU_EMAIL must be a valid email address, separated by commas." >&2
            exit 1
        fi
    done
    if [[ "$DEBUG_MENU_EMAIL" == *, ]]; then
        echo "DEBUG_MENU_EMAIL cannot end with a comma." >&2
        exit 1
    fi
fi

# Enter repository
cd "$REPO"

# Fetch latest changes
echo "Fetching latest changes..."
git fetch origin "$BRANCH"

# Update local repository (only fast-forward)
echo "Updating repository..."
git merge --ff-only "origin/$BRANCH"

# Store the non-secret allowlist where OpenResty can read it without relying
# on the environment of an already-running master process.
debug_email_file="$REPO/lua/debug_menu_email.txt"
if [[ -n "${DEBUG_MENU_EMAIL:-}" ]]; then
    debug_email_tmp="$(mktemp "$REPO/lua/.debug_menu_email.XXXXXX")"
    printf '%s\n' "$DEBUG_MENU_EMAIL" > "$debug_email_tmp"
    chmod 644 "$debug_email_tmp"
    mv -f "$debug_email_tmp" "$debug_email_file"
else
    rm -f "$debug_email_file"
fi

# The key pair that signs reminder push messages. Made once, the first time
# this runs; an existing pair is always kept (a new one would break every
# reminder people have turned on). The site only offers reminders when the
# public key is in place.
if ! sudo test -f /etc/mysite/vapid_private.pem; then
    echo "Making the reminder key pair..."
    sudo sh "$REPO/reminders/make_vapid_keys.sh" /etc/mysite
fi
vapid_public_file="$REPO/lua/vapid_public_key.txt"
if [[ -r /etc/mysite/vapid_public.txt ]]; then
    install -m 644 /etc/mysite/vapid_public.txt "$vapid_public_file"
else
    rm -f "$vapid_public_file"
fi

# Apply pending database migrations before switching the running configuration.
echo "Running database migrations..."
"$REPO/db/migrate.sh"

# The version stamp on the page's scripts and styles: the commit just
# deployed (lua/osiris/asset_version.lua). Phones keep stamped files, so
# a new stamp on every deploy is what makes them fetch the new ones. It is
# read when OpenResty reloads below.
asset_version_tmp="$(mktemp "$REPO/lua/.asset_version.XXXXXX")"
git rev-parse --short=12 HEAD > "$asset_version_tmp"
chmod 644 "$asset_version_tmp"
mv -f "$asset_version_tmp" "$REPO/lua/asset_version.txt"

# Test OpenResty configuration
echo "Testing OpenResty configuration..."
sudo "$OPENRESTY" -p "$REPO/" -c nginx.conf -t

# Reload OpenResty
echo "Reloading OpenResty..."
sudo "$OPENRESTY" -p "$REPO/" -c nginx.conf -s reload

echo "Deployment successful!"