#!/usr/bin/env sh
set -eu

REPO="endrico-fn/musick"
USER_AGENT="musick-installer"

MODE="install"
PURGE=0
ASSUME_YES=0
TARGET_VERSION="${MUSICK_VERSION:-}"

TMP_DIR=""
TMP_APPIMAGE=""

strip_trailing_slash() {
  val="$1"
  while [ "$val" != "/" ] && [ "${val%/}" != "$val" ]; do
    val="${val%/}"
  done
  printf '%s' "$val"
}

DATA_HOME="$(strip_trailing_slash "${MUSICK_DATA_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}}")"
CONFIG_HOME="$(strip_trailing_slash "${XDG_CONFIG_HOME:-$HOME/.config}")"
CACHE_HOME="$(strip_trailing_slash "${XDG_CACHE_HOME:-$HOME/.cache}")"
STATE_HOME="$(strip_trailing_slash "${XDG_STATE_HOME:-$HOME/.local/state}")"
BIN_DIR="$(strip_trailing_slash "${MUSICK_BIN_DIR:-$HOME/.local/bin}")"
API_BASE="$(strip_trailing_slash "${MUSICK_API_BASE:-https://api.github.com}")"
RAW_BASE="$(strip_trailing_slash "${MUSICK_RAW_BASE:-https://raw.githubusercontent.com}")"

APP_DIR="$DATA_HOME/musick/app"
APPIMAGE_PATH="$APP_DIR/musick.AppImage"
BIN_LINK="$BIN_DIR/musick"
DESKTOP_DIR="$DATA_HOME/applications"
DESKTOP_FILE="$DESKTOP_DIR/musick.desktop"
ICON_SVG_DIR="$DATA_HOME/icons/hicolor/scalable/apps"
ICON_PNG_DIR="$DATA_HOME/icons/hicolor/256x256/apps"
ICON_SVG_PATH="$ICON_SVG_DIR/musick.svg"
ICON_PNG_PATH="$ICON_PNG_DIR/musick.png"

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != "dumb" ]; then
  C_RESET="$(printf '\033[0m')"
  C_BOLD="$(printf '\033[1m')"
  C_DIM="$(printf '\033[2m')"
  C_GREEN="$(printf '\033[32m')"
  C_YELLOW="$(printf '\033[33m')"
  C_RED="$(printf '\033[31m')"
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
fi

info() {
  printf '%s==>%s %s\n' "$C_BOLD" "$C_RESET" "$1"
}

ok() {
  printf '%s[ok]%s %s\n' "$C_GREEN" "$C_RESET" "$1"
}

warn() {
  printf '%s[warn]%s %s\n' "$C_YELLOW" "$C_RESET" "$1" >&2
}

die() {
  printf '%s[error]%s %s\n' "$C_RED" "$C_RESET" "$1" >&2
  exit 1
}

cleanup() {
  if [ -n "${TMP_APPIMAGE:-}" ] && [ -e "$TMP_APPIMAGE" ]; then
    rm -f "$TMP_APPIMAGE"
  fi
  if [ -n "${TMP_DIR:-}" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}

trap 'rc=$?; cleanup; exit "$rc"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

usage() {
  cat <<'EOF'
musick Linux Installer (AppImage, user-local, zero sudo)

Usage:
  install.sh [options]

Options:
  --update          Update an existing musick installation atomically
  --version <tag>   Install a specific release tag (e.g. v0.3.0)
  --uninstall       Remove app binary, CLI symlink, desktop entry, and icons
                    (preserves library, downloads, config, cache, and state)
  --purge           With --uninstall, also remove all musick XDG data directories
  --yes             Skip confirmation prompt when used with --uninstall --purge
  -h, --help        Show this help text and exit

Environment overrides:
  MUSICK_DATA_HOME  Override XDG_DATA_HOME (default: $HOME/.local/share)
  MUSICK_BIN_DIR    Override CLI symlink directory (default: $HOME/.local/bin)
  MUSICK_VERSION    Override release tag to install
  MUSICK_API_BASE   Override GitHub API base URL (default: https://api.github.com)
  MUSICK_RAW_BASE   Override raw GitHub base URL (default: https://raw.githubusercontent.com)
  NO_COLOR          Disable ANSI color output when non-empty
EOF
}

parse_args() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --update)
        MODE="update"
        shift
        ;;
      --version)
        if [ "$#" -lt 2 ] || [ -z "$2" ]; then
          die "--version requires a release tag (e.g. --version v0.3.0)"
        fi
        TARGET_VERSION="$2"
        shift 2
        ;;
      --version=*)
        TARGET_VERSION="${1#--version=}"
        if [ -z "$TARGET_VERSION" ]; then
          die "--version= requires a non-empty release tag"
        fi
        shift
        ;;
      --uninstall)
        MODE="uninstall"
        shift
        ;;
      --purge)
        PURGE=1
        shift
        ;;
      --yes)
        ASSUME_YES=1
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        die "Unknown option: $1 (run with --help for usage)"
        ;;
    esac
  done

  if [ "$PURGE" -eq 1 ] && [ "$MODE" != "uninstall" ]; then
    die "--purge can only be used together with --uninstall"
  fi
}

check_platform() {
  os_name="$(uname -s)"
  arch_name="$(uname -m)"

  if [ "$os_name" != "Linux" ]; then
    die "Unsupported OS: $os_name. This installer supports Linux x86_64 only."
  fi
  if [ "$arch_name" != "x86_64" ]; then
    die "Unsupported architecture: $arch_name. Only x86_64 builds are currently published."
  fi
}

detect_downloader() {
  if command -v curl >/dev/null 2>&1; then
    DOWNLOADER="curl"
  elif command -v wget >/dev/null 2>&1; then
    DOWNLOADER="wget"
  else
    die "Neither curl nor wget was found. Please install one and retry."
  fi
}

detect_hasher() {
  if command -v sha256sum >/dev/null 2>&1; then
    HASHER="sha256sum"
  elif command -v shasum >/dev/null 2>&1; then
    HASHER="shasum"
  else
    die "Neither sha256sum nor shasum was found. Please install coreutils and retry."
  fi
}

fetch_to_file() {
  url="$1"
  dest="$2"
  accept="${3:-}"

  if [ "$DOWNLOADER" = "curl" ]; then
    if [ -n "$accept" ]; then
      curl -fsSL -H "User-Agent: $USER_AGENT" -H "Accept: $accept" -o "$dest" "$url"
    else
      curl -fsSL -H "User-Agent: $USER_AGENT" -o "$dest" "$url"
    fi
  else
    if [ -n "$accept" ]; then
      wget -q --header="User-Agent: $USER_AGENT" --header="Accept: $accept" -O "$dest" "$url"
    else
      wget -q --header="User-Agent: $USER_AGENT" -O "$dest" "$url"
    fi
  fi
}

compute_sha256() {
  if [ "$HASHER" = "sha256sum" ]; then
    sha256sum "$1" | awk '{print tolower($1)}'
  else
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  fi
}

is_sha256_hex() {
  [ "${#1}" -eq 64 ] || return 1
  case "$1" in
    *[!0-9a-f]*) return 1 ;;
    *) return 0 ;;
  esac
}

is_http_url() {
  case "$1" in
    https://*|http://*) return 0 ;;
    *) return 1 ;;
  esac
}

parse_release_json() {
  json_file="$1"

  if command -v jq >/dev/null 2>&1; then
    jq -r '
      (.tag_name // ""),
      (
        (
          [.assets[]? | select((.name // "") | endswith(".AppImage"))]
          | (map(select((.name | test("x86_64|amd64"; "i")))) + .)
          | .[0]
        ) as $a
        | ($a.name // ""), ($a.browser_download_url // ""), ($a.digest // "")
      ),
      (([.assets[]? | select(.name == "SHA256SUMS.txt")][0].browser_download_url) // "")
    ' "$json_file"
    return $?
  fi

  if command -v python3 >/dev/null 2>&1; then
    python3 - "$json_file" <<'PYEOF'
import json
import sys

with open(sys.argv[1], "r", encoding="utf-8") as fh:
    data = json.load(fh)

tag = data.get("tag_name") or ""
assets = data.get("assets") or []
appimages = [
    a for a in assets
    if isinstance(a, dict)
    and isinstance(a.get("name"), str)
    and a["name"].endswith(".AppImage")
]
preferred = [
    a for a in appimages
    if "x86_64" in a["name"].lower() or "amd64" in a["name"].lower()
]
asset = (preferred or appimages or [{}])[0]
sums = next(
    (a for a in assets if isinstance(a, dict) and a.get("name") == "SHA256SUMS.txt"),
    {},
)

for value in (
    tag,
    asset.get("name") or "",
    asset.get("browser_download_url") or "",
    asset.get("digest") or "",
    sums.get("browser_download_url") or "",
):
    print(str(value).replace("\r", "").replace("\n", ""))
PYEOF
    return $?
  fi

  awk '
    function read_string(   val, c, e) {
      val = ""
      pos++
      while (pos <= total) {
        c = substr(buf, pos, 1)
        pos++
        if (c == "\\") {
          if (pos > total) break
          e = substr(buf, pos, 1)
          pos++
          if (e == "\"" || e == "\\" || e == "/") {
            val = val e
          } else if (e == "t") {
            val = val "\t"
          } else if (e == "n" || e == "r" || e == "b" || e == "f") {
            # Strip control escapes so line-oriented output cannot be injected.
          } else {
            val = val e
          }
        } else if (c == "\"") {
          break
        } else if (c != "\n" && c != "\r") {
          val = val c
        }
      }
      return val
    }

    {
      buf = buf $0 "\n"
    }

    END {
      total = length(buf)
      pos = 1
      d = 0
      in_assets = 0
      in_asset_obj = 0
      asset_count = 0
      tag_name = ""

      while (pos <= total) {
        ch = substr(buf, pos, 1)
        if (ch == " " || ch == "\t" || ch == "\n" || ch == "\r") {
          pos++
        } else if (ch == "{") {
          d++
          container[d] = "obj"
          expect_key[d] = 1
          key[d] = ""
          if (in_assets && d == 3) {
            asset_count++
            a_name[asset_count] = ""
            a_url[asset_count] = ""
            a_digest[asset_count] = ""
            in_asset_obj = 1
          }
          pos++
        } else if (ch == "}") {
          if (in_asset_obj && d == 3) {
            in_asset_obj = 0
          }
          if (d > 0) d--
          pos++
        } else if (ch == "[") {
          if (d == 1 && container[1] == "obj" && expect_key[1] == 0 && key[1] == "assets") {
            in_assets = 1
          }
          d++
          container[d] = "arr"
          expect_key[d] = 0
          key[d] = ""
          pos++
        } else if (ch == "]") {
          if (in_assets && d == 2) {
            in_assets = 0
          }
          if (d > 0) d--
          pos++
        } else if (ch == ":") {
          if (d > 0 && container[d] == "obj") {
            expect_key[d] = 0
          }
          pos++
        } else if (ch == ",") {
          if (d > 0 && container[d] == "obj") {
            expect_key[d] = 1
          }
          pos++
        } else if (ch == "\"") {
          val = read_string()
          if (d > 0 && container[d] == "obj") {
            if (expect_key[d] == 1) {
              key[d] = val
            } else if (d == 1 && key[1] == "tag_name") {
              tag_name = val
            } else if (in_asset_obj && d == 3) {
              if (key[3] == "name") {
                a_name[asset_count] = val
              } else if (key[3] == "browser_download_url") {
                a_url[asset_count] = val
              } else if (key[3] == "digest") {
                a_digest[asset_count] = val
              }
            }
          }
        } else {
          pos++
        }
      }

      first_idx = 0
      pref_idx = 0
      sums_url = ""
      for (k = 1; k <= asset_count; k++) {
        name = a_name[k]
        if (name == "SHA256SUMS.txt" && sums_url == "") {
          sums_url = a_url[k]
        }
        nlen = length(name)
        if (nlen >= 9 && substr(name, nlen - 8) == ".AppImage") {
          if (first_idx == 0) first_idx = k
          lc = tolower(name)
          if (pref_idx == 0 && (index(lc, "x86_64") > 0 || index(lc, "amd64") > 0)) {
            pref_idx = k
          }
        }
      }

      chosen = (pref_idx > 0) ? pref_idx : first_idx
      print tag_name
      print (chosen > 0 ? a_name[chosen] : "")
      print (chosen > 0 ? a_url[chosen] : "")
      print (chosen > 0 ? a_digest[chosen] : "")
      print sums_url
    }
  ' "$json_file"
}

lookup_sha256sum() {
  sums_file="$1"
  target_name="$2"

  awk -v target="$target_name" '
    {
      line = $0
      sub(/\r$/, "", line)
      if (length(line) < 66) next
      hash = tolower(substr(line, 1, 64))
      if (hash !~ /^[0-9a-f]+$/) next
      rest = substr(line, 65)
      if (rest !~ /^[ \t]/) next
      sub(/^[ \t]+\*?/, "", rest)
      if (substr(rest, 1, 2) == "./") {
        rest = substr(rest, 3)
      }
      if (rest == target) {
        print hash
        exit
      }
    }
  ' "$sums_file"
}

escape_desktop_exec() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/`/\\`/g; s/\$/\\$/g; s/%/%%/g'
}

refresh_desktop_caches() {
  if command -v update-desktop-database >/dev/null 2>&1 && [ -d "$DESKTOP_DIR" ]; then
    update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
  fi
  if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -d "$DATA_HOME/icons/hicolor" ]; then
    gtk-update-icon-cache -f -t "$DATA_HOME/icons/hicolor" >/dev/null 2>&1 || true
  fi
}

has_fuse2() {
  if command -v ldconfig >/dev/null 2>&1; then
    if ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
      return 0
    fi
  fi
  for candidate in \
    /lib/x86_64-linux-gnu/libfuse.so.2 \
    /usr/lib/x86_64-linux-gnu/libfuse.so.2 \
    /usr/lib64/libfuse.so.2 \
    /usr/lib/libfuse.so.2 \
    /lib64/libfuse.so.2 \
    /lib/libfuse.so.2; do
    if [ -e "$candidate" ]; then
      return 0
    fi
  done
  return 1
}

write_desktop_entry() {
  mkdir -p "$DESKTOP_DIR"
  escaped_exec="$(escape_desktop_exec "$APPIMAGE_PATH")"
  desktop_tmp="$TMP_DIR/musick.desktop"
  cat >"$desktop_tmp" <<EOF
[Desktop Entry]
Name=musick
GenericName=Music Streaming Client
Comment=Utilitarian neutral-black pure-audio music streaming client
Exec="${escaped_exec}" %U
Icon=musick
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Player;
StartupWMClass=musick
Keywords=music;streaming;audio;player;lossless;
EOF
  chmod 0644 "$desktop_tmp"
  mv -f "$desktop_tmp" "$DESKTOP_FILE"
}

fetch_icons() {
  tag="$1"
  svg_url="${RAW_BASE}/${REPO}/${tag}/src-tauri/icons/icon.svg"
  png_url="${RAW_BASE}/${REPO}/${tag}/src-tauri/icons/128x128@2x.png"
  svg_tmp="$TMP_DIR/musick.svg"
  png_tmp="$TMP_DIR/musick.png"

  if fetch_to_file "$svg_url" "$svg_tmp" && [ -s "$svg_tmp" ]; then
    mkdir -p "$ICON_SVG_DIR"
    chmod 0644 "$svg_tmp"
    mv -f "$svg_tmp" "$ICON_SVG_PATH"
  else
    warn "Could not download SVG icon ($svg_url); continuing without it."
  fi

  if fetch_to_file "$png_url" "$png_tmp" && [ -s "$png_tmp" ]; then
    mkdir -p "$ICON_PNG_DIR"
    chmod 0644 "$png_tmp"
    mv -f "$png_tmp" "$ICON_PNG_PATH"
  else
    warn "Could not download PNG icon ($png_url); continuing without it."
  fi
}

do_install() {
  check_platform
  detect_downloader
  detect_hasher

  if [ -n "$TARGET_VERSION" ]; then
    case "$TARGET_VERSION" in
      [0-9]*) TARGET_VERSION="v$TARGET_VERSION" ;;
    esac
    release_api_url="${API_BASE}/repos/${REPO}/releases/tags/${TARGET_VERSION}"
    info "Resolving musick release ${TARGET_VERSION}..."
  else
    release_api_url="${API_BASE}/repos/${REPO}/releases/latest"
    info "Resolving latest musick release..."
  fi

  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/musick-install.XXXXXX")"
  release_json="$TMP_DIR/release.json"
  meta_file="$TMP_DIR/meta.txt"

  if ! fetch_to_file "$release_api_url" "$release_json" "application/vnd.github+json"; then
    die "Failed to fetch release metadata from $release_api_url"
  fi

  if ! parse_release_json "$release_json" >"$meta_file"; then
    die "Failed to parse release metadata JSON"
  fi

  tag_name="$(sed -n '1p' "$meta_file")"
  asset_name="$(sed -n '2p' "$meta_file")"
  asset_url="$(sed -n '3p' "$meta_file")"
  asset_digest="$(sed -n '4p' "$meta_file")"
  sums_url="$(sed -n '5p' "$meta_file")"

  if [ -z "$tag_name" ]; then
    die "Release metadata is missing tag_name."
  fi
  case "$tag_name" in
    */*|*..*|*[[:space:]]*) die "Refusing invalid release tag: $tag_name" ;;
  esac

  if [ -z "$asset_name" ] || [ -z "$asset_url" ]; then
    die "No Linux .AppImage asset found in release ${tag_name}."
  fi
  case "$asset_name" in
    .|..|*/*) die "Refusing invalid asset filename: $asset_name" ;;
  esac
  if ! is_http_url "$asset_url"; then
    die "Refusing non-HTTP asset URL: $asset_url"
  fi

  expected_sha=""
  checksum_source=""

  if [ -n "$sums_url" ]; then
    if ! is_http_url "$sums_url"; then
      die "Refusing non-HTTP SHA256SUMS.txt URL: $sums_url"
    fi
    sums_tmp="$TMP_DIR/SHA256SUMS.txt"
    if fetch_to_file "$sums_url" "$sums_tmp" && [ -s "$sums_tmp" ]; then
      candidate_sha="$(lookup_sha256sum "$sums_tmp" "$asset_name")"
      if [ -n "$candidate_sha" ]; then
        expected_sha="$candidate_sha"
        checksum_source="SHA256SUMS.txt"
      fi
    else
      warn "Could not download SHA256SUMS.txt; falling back to GitHub API asset digest."
    fi
  fi

  if [ -z "$expected_sha" ] && [ -n "$asset_digest" ]; then
    lower_digest="$(printf '%s' "$asset_digest" | tr '[:upper:]' '[:lower:]')"
    case "$lower_digest" in
      sha256:*)
        candidate_sha="${lower_digest#sha256:}"
        if is_sha256_hex "$candidate_sha"; then
          expected_sha="$candidate_sha"
          checksum_source="GitHub API digest"
        fi
        ;;
    esac
  fi

  if [ -z "$expected_sha" ] || ! is_sha256_hex "$expected_sha"; then
    die "No valid SHA-256 checksum available for ${asset_name} in ${tag_name}. Aborting without modifying existing installation."
  fi

  mkdir -p "$APP_DIR"
  TMP_APPIMAGE="$APP_DIR/.musick.AppImage.tmp.$$"

  if [ "$MODE" = "update" ]; then
    info "Downloading ${asset_name} (${tag_name}) for atomic update..."
  else
    info "Downloading ${asset_name} (${tag_name})..."
  fi

  if ! fetch_to_file "$asset_url" "$TMP_APPIMAGE"; then
    die "Failed to download ${asset_name} from ${asset_url}"
  fi

  if [ ! -s "$TMP_APPIMAGE" ]; then
    die "Downloaded AppImage is empty."
  fi

  actual_sha="$(compute_sha256 "$TMP_APPIMAGE")"
  if [ "$actual_sha" != "$expected_sha" ]; then
    die "SHA-256 checksum mismatch for ${asset_name} (expected ${expected_sha}, got ${actual_sha}). Existing installation was not modified."
  fi
  ok "Verified SHA-256 checksum (${checksum_source})."

  chmod 0755 "$TMP_APPIMAGE"
  mv -f "$TMP_APPIMAGE" "$APPIMAGE_PATH"
  TMP_APPIMAGE=""

  mkdir -p "$BIN_DIR"
  ln -sf "$APPIMAGE_PATH" "$BIN_LINK"

  fetch_icons "$tag_name"
  write_desktop_entry
  refresh_desktop_caches

  if [ "$MODE" = "update" ]; then
    ok "Updated musick to ${tag_name}."
  else
    ok "Installed musick ${tag_name}."
  fi

  printf '  %sAppImage:%s %s\n' "$C_DIM" "$C_RESET" "$APPIMAGE_PATH"
  printf '  %sCommand:%s  %s\n' "$C_DIM" "$C_RESET" "$BIN_LINK"
  printf '  %sLauncher:%s %s\n' "$C_DIM" "$C_RESET" "$DESKTOP_FILE"

  if ! has_fuse2; then
    warn "FUSE2 (libfuse.so.2) was not detected. AppImages require FUSE2 on most distros:"
    printf '  Ubuntu 24.04+:         sudo apt install libfuse2t64\n' >&2
    printf '  Debian / older Ubuntu: sudo apt install libfuse2\n' >&2
    printf '  Fedora / RHEL:         sudo dnf install fuse-libs\n' >&2
    printf '  Arch Linux:            sudo pacman -S fuse2\n' >&2
    printf '  Workaround:            APPIMAGE_EXTRACT_AND_RUN=1 "%s"\n' "$APPIMAGE_PATH" >&2
  fi

  case ":${PATH:-}:" in
    *":${BIN_DIR}:"*)
      ;;
    *)
      printf '\n%sTip:%s %s is not in your PATH. The application menu launcher works immediately.\n' "$C_BOLD" "$C_RESET" "$BIN_DIR"
      printf 'To run "musick" from a terminal, add this to your shell profile:\n'
      printf '  export PATH="%s:$PATH"\n' "$BIN_DIR"
      ;;
  esac
}

remove_managed_symlink() {
  if [ -L "$BIN_LINK" ]; then
    target=""
    if command -v readlink >/dev/null 2>&1; then
      target="$(readlink "$BIN_LINK" 2>/dev/null || true)"
    fi
    if [ "$target" = "$APPIMAGE_PATH" ]; then
      rm -f "$BIN_LINK"
      ok "Removed CLI symlink: $BIN_LINK"
    else
      warn "Leaving $BIN_LINK untouched (points to '${target:-unknown}', not '$APPIMAGE_PATH')."
    fi
  elif [ -e "$BIN_LINK" ]; then
    warn "Leaving $BIN_LINK untouched (not a managed symlink)."
  fi
}

remove_managed_desktop_file() {
  if [ -f "$DESKTOP_FILE" ] || [ -L "$DESKTOP_FILE" ]; then
    if grep -Fq 'musick.AppImage' "$DESKTOP_FILE" 2>/dev/null || grep -Fq 'StartupWMClass=musick' "$DESKTOP_FILE" 2>/dev/null; then
      rm -f "$DESKTOP_FILE"
      ok "Removed desktop entry: $DESKTOP_FILE"
    else
      warn "Leaving $DESKTOP_FILE untouched (does not look like a musick desktop entry)."
    fi
  fi
}

do_uninstall() {
  if [ "$PURGE" -eq 1 ]; then
    for base in "$DATA_HOME" "$CONFIG_HOME" "$CACHE_HOME" "$STATE_HOME"; do
      if [ -z "$base" ] || [ "$base" = "/" ]; then
        die "Refusing to purge invalid XDG base path: '$base'"
      fi
    done
  fi

  if [ "$PURGE" -eq 1 ] && [ "$ASSUME_YES" -ne 1 ]; then
    if [ ! -t 0 ]; then
      die "Refusing to purge without confirmation on a non-interactive shell. Re-run with --yes."
    fi
    printf 'Remove all musick data, library, downloads, config, cache, and state? [y/N] '
    IFS= read -r answer || answer=""
    case "$answer" in
      y|Y|yes|YES)
        ;;
      *)
        info "Purge canceled."
        exit 0
        ;;
    esac
  fi

  info "Removing managed musick application files..."

  if [ -f "$APPIMAGE_PATH" ] || [ -L "$APPIMAGE_PATH" ]; then
    rm -f "$APPIMAGE_PATH"
    ok "Removed AppImage: $APPIMAGE_PATH"
  fi
  if [ -d "$APP_DIR" ]; then
    rmdir "$APP_DIR" 2>/dev/null || true
  fi

  remove_managed_symlink
  remove_managed_desktop_file

  if [ -f "$ICON_SVG_PATH" ] || [ -L "$ICON_SVG_PATH" ]; then
    rm -f "$ICON_SVG_PATH"
  fi
  if [ -f "$ICON_PNG_PATH" ] || [ -L "$ICON_PNG_PATH" ]; then
    rm -f "$ICON_PNG_PATH"
  fi

  refresh_desktop_caches

  if [ "$PURGE" -eq 1 ]; then
    for dir in \
      "$DATA_HOME/musick" \
      "$CONFIG_HOME/musick" \
      "$CACHE_HOME/musick" \
      "$STATE_HOME/musick"; do
      if [ -d "$dir" ] || [ -L "$dir" ]; then
        rm -rf "$dir"
        ok "Purged directory: $dir"
      fi
    done
    ok "musick and all associated XDG data directories were removed."
  else
    ok "Uninstalled musick application files."
    preserved=0
    for dir in \
      "$DATA_HOME/musick" \
      "$CONFIG_HOME/musick" \
      "$CACHE_HOME/musick" \
      "$STATE_HOME/musick"; do
      if [ -e "$dir" ]; then
        if [ "$preserved" -eq 0 ]; then
          printf '\nPreserved user data:\n'
          preserved=1
        fi
        printf '  %s\n' "$dir"
      fi
    done
    if [ "$preserved" -eq 1 ]; then
      printf 'To delete these directories as well, run with --uninstall --purge.\n'
    fi
  fi
}

main() {
  parse_args "$@"
  case "$MODE" in
    uninstall)
      do_uninstall
      ;;
    install|update)
      do_install
      ;;
  esac
}

main "$@"
