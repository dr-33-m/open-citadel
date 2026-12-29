#!/bin/sh
# Starts the server as an ordinary user rather than root.
#
# /data is a volume, and one made before this ran is owned by root, which the
# user could not write the database into. So the container starts as root only
# long enough to hand /data over, then drops to `node` for good.
set -e
chown -R node:node /data
exec env HOME=/home/node su-exec node "$@"
