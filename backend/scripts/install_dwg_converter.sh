#!/usr/bin/env bash
# Build a pinned stable upstream release with security fixes.
# Invoked during deployment, never in response to an uploaded file.
set -euo pipefail

predio_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cad_install="${PREDIO_CAD_DIR:-${predio_root}/.cad}"
cad_version="0.15"
cad_sha256="fa24ad4798fcb68ac3432bc6658f037a58d094bde764fa2ca32d86a25266b48d"
cad_source_url="https://github.com/LibreDWG/libredwg/releases/download/${cad_version}/libredwg-${cad_version}.tar.xz"
cad_mirror_url="https://ftp.gnu.org/gnu/libredwg/libredwg-${cad_version}.tar.xz"

if [[ -x "${cad_install}/bin/dwg2dxf" ]] && \
   [[ "$("${cad_install}/bin/dwg2dxf" --version)" == "dwg2dxf ${cad_version}" ]]; then
  printf 'DWG converter %s is ready.\n' "${cad_version}"
  exit 0
fi

cad_build="$(mktemp -d "${TMPDIR:-/tmp}/predio-cad-build.XXXXXX")"
trap 'rm -rf "${cad_build}"' EXIT
cad_archive="${cad_build}/source.tar.xz"
printf 'Building DWG converter %s.\n' "${cad_version}"
download_verified() {
  curl --fail --location --silent --show-error --retry 2 --max-time 120 \
    "$1" --output "${cad_archive}" &&
    printf '%s  %s\n' "${cad_sha256}" "${cad_archive}" | sha256sum --check --status
}
if ! download_verified "${cad_source_url}"; then
  printf 'Primary archive unavailable or failed integrity check; trying GNU mirror.\n' >&2
  cad_source_url="${cad_mirror_url}"
  download_verified "${cad_source_url}"
fi
tar -xJf "${cad_archive}" -C "${cad_build}"
cd "${cad_build}/libredwg-${cad_version}"
./configure --disable-bindings --disable-docs --disable-shared
make -j2
mkdir -p "${cad_install}/bin" "${cad_install}/share/libredwg"
install -m 755 programs/dwg2dxf "${cad_install}/bin/dwg2dxf"
install -m 644 COPYING "${cad_install}/share/libredwg/COPYING"
printf 'GNU LibreDWG %s\nSource: %s\nSHA-256: %s\n' \
  "${cad_version}" "${cad_source_url}" "${cad_sha256}" \
  > "${cad_install}/share/libredwg/SOURCE.txt"
"${cad_install}/bin/dwg2dxf" --version
