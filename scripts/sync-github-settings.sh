#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Sync GitHub Security & Ruleset Settings
# Mirrors hardened repo settings from `aequitas-core` to sibling Foundation repos
# (`aequitas-foundation-web`, `aequitas-governance`, etc.) via GitHub REST API.
#
# Requirements:
#   A short-lived GitHub Fine-Grained PAT (or classic `repo` + `admin:repo_hook` PAT)
#   with Administration (Read & Write) and Actions (Read & Write) on target repos.
#
# Usage:
#   bash scripts/sync-github-settings.sh --dry-run
#   bash scripts/sync-github-settings.sh
#   bash scripts/sync-github-settings.sh aequitas-foundation-web
# ==============================================================================

set -euo pipefail

OWNER="${GITHUB_OWNER:-aequitasnexusfoundation}"
SOURCE_REPO="${GITHUB_SOURCE_REPO:-aequitas-core}"
DRY_RUN=false
TARGETS=()

for arg in "$@"; do
  if [[ "$arg" == "--dry-run" ]]; then
    DRY_RUN=true
  else
    TARGETS+=("$arg")
  fi
done

if [[ ${#TARGETS[@]} -eq 0 ]]; then
  TARGETS=("aequitas-foundation-web" "aequitas-governance")
fi

if [[ -z "${GITHUB_TOKEN:-}" ]]; then
  read -rsp "Paste short-lived GitHub PAT (hidden): " GITHUB_TOKEN
  echo ""
fi
if [[ -z "${GITHUB_TOKEN}" ]]; then
  echo "ERROR: GITHUB_TOKEN is required." >&2
  exit 1
fi
export GITHUB_TOKEN

python3 - "${OWNER}" "${SOURCE_REPO}" "${DRY_RUN}" "${TARGETS[@]}" <<'PYEOF'
import json
import os
import sys
import urllib.error
import urllib.request

owner = sys.argv[1]
source_repo = sys.argv[2]
dry_run = sys.argv[3].lower() == "true"
targets = sys.argv[4:]
token = os.environ["GITHUB_TOKEN"]

API = "https://api.github.com"

def gh(method, path, payload=None, allow_404=False):
    url = f"{API}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, (json.loads(body) if body else {})
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        if allow_404 and e.code == 404:
            return 404, None
        raise RuntimeError(f"GitHub API {method} {path} failed ({e.code}): {err_body}") from e

print(f"==========================================================================")
print(f" Syncing GitHub Hardening Settings ({owner}/{source_repo} -> {', '.join(targets)})")
print(f" Mode: {'DRY-RUN (no writes)' if dry_run else 'LIVE APPLY'}")
print(f"==========================================================================")

# 1. Inspect source rulesets & Actions permissions from aequitas-core
_, src_rulesets = gh("GET", f"/repos/{owner}/{source_repo}/rulesets")
branch_rulesets = []
for rs in src_rulesets:
    if rs.get("target") == "branch" and rs.get("enforcement") == "active":
        _, detail = gh("GET", f"/repos/{owner}/{source_repo}/rulesets/{rs['id']}")
        branch_rulesets.append(detail)

_, src_actions_perm = gh("GET", f"/repos/{owner}/{source_repo}/actions/permissions")
_, src_workflow_perm = gh("GET", f"/repos/{owner}/{source_repo}/actions/permissions/workflow")

print(f"Source `{source_repo}` loaded: {len(branch_rulesets)} active branch ruleset(s), "
      f"sha_pinning_required={src_actions_perm.get('sha_pinning_required')}, "
      f"default_workflow_permissions={src_workflow_perm.get('default_workflow_permissions')}")

for repo in targets:
    print(f"\n--- Target: {owner}/{repo} ---")

    # A. Disable unused Wiki & enable Secret Protection + Push Protection
    repo_patch = {
        "has_wiki": False,
        "security_and_analysis": {
            "secret_scanning": {"status": "enabled"},
            "secret_scanning_push_protection": {"status": "enabled"},
        },
    }
    if dry_run:
        print(f"  [DRY-RUN] PATCH /repos/{owner}/{repo} -> {json.dumps(repo_patch)}")
    else:
        gh("PATCH", f"/repos/{owner}/{repo}", repo_patch)
        print("  ✓ Disabled Wiki + enabled Secret Protection & Push Protection")

    # B. Enable Private Vulnerability Reporting & Dependabot Vulnerability Alerts
    for label, method, ep in [
        ("Private Vulnerability Reporting", "PUT", f"/repos/{owner}/{repo}/private-vulnerability-reporting"),
        ("Dependabot Vulnerability Alerts", "PUT", f"/repos/{owner}/{repo}/vulnerability-alerts"),
        ("Dependabot Automated Security Fixes", "PUT", f"/repos/{owner}/{repo}/automated-security-fixes"),
    ]:
        if dry_run:
            print(f"  [DRY-RUN] {method} {ep} ({label})")
        else:
            try:
                gh(method, ep)
                print(f"  ✓ Enabled {label}")
            except RuntimeError as e:
                print(f"  ! Skipped {label}: {e}")

    # C. Sync Actions permissions (SHA pinning + read-only GITHUB_TOKEN)
    actions_payload = {
        "enabled": src_actions_perm.get("enabled", True),
        "allowed_actions": src_actions_perm.get("allowed_actions", "all"),
        "sha_pinning_required": src_actions_perm.get("sha_pinning_required", True),
    }
    workflow_payload = {
        "default_workflow_permissions": src_workflow_perm.get("default_workflow_permissions", "read"),
        "can_approve_pull_request_reviews": src_workflow_perm.get("can_approve_pull_request_reviews", False),
    }
    if dry_run:
        print(f"  [DRY-RUN] PUT actions/permissions -> {json.dumps(actions_payload)}")
        print(f"  [DRY-RUN] PUT actions/permissions/workflow -> {json.dumps(workflow_payload)}")
    else:
        gh("PUT", f"/repos/{owner}/{repo}/actions/permissions", actions_payload)
        gh("PUT", f"/repos/{owner}/{repo}/actions/permissions/workflow", workflow_payload)
        print("  ✓ Synced Actions permissions (SHA pinning + read-only default token)")

    # D. Sync Branch Rulesets (stripping aequitas-core-specific status check names)
    _, existing_rulesets = gh("GET", f"/repos/{owner}/{repo}/rulesets")
    existing_by_name = {r["name"]: r["id"] for r in existing_rulesets}

    for src in branch_rulesets:
        # Strip aequitas-core-specific status check names so sibling repos aren't blocked by missing jobs
        cleaned_rules = [r for r in src.get("rules", []) if r.get("type") != "required_status_checks"]
        ruleset_payload = {
            "name": src["name"],
            "target": "branch",
            "enforcement": src.get("enforcement", "active"),
            "bypass_actors": src.get("bypass_actors", []),
            "conditions": src.get("conditions", {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}}),
            "rules": cleaned_rules,
        }
        if src["name"] in existing_by_name:
            rid = existing_by_name[src["name"]]
            if dry_run:
                print(f"  [DRY-RUN] PUT ruleset '{src['name']}' (id={rid}, {len(cleaned_rules)} rules)")
            else:
                gh("PUT", f"/repos/{owner}/{repo}/rulesets/{rid}", ruleset_payload)
                print(f"  ✓ Updated branch ruleset '{src['name']}' ({len(cleaned_rules)} rules)")
        else:
            if dry_run:
                print(f"  [DRY-RUN] POST ruleset '{src['name']}' ({len(cleaned_rules)} rules)")
            else:
                gh("POST", f"/repos/{owner}/{repo}/rulesets", ruleset_payload)
                print(f"  ✓ Created branch ruleset '{src['name']}' ({len(cleaned_rules)} rules)")

print("\nDone! Remember to revoke your short-lived PAT once finished.")
PYEOF
unset GITHUB_TOKEN
