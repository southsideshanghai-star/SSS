#!/bin/bash
cd "$(dirname "$0")"
for v in "jp day" "jp eve" "sc day" "sc eve" "md day" "md eve"; do set -- $v
 for t in V 0 1; do [ -s cache/b_$1_$2_$t.npy ] && [ cache/b_$1_$2_$t.npy -nt cache/geo.pkl ] && [ -z "$FORCE" ] && continue
  s=36; [ $t = V ] && s=96; TH=${TH:-3} ../bv/bin/python bake.py $1 $2 $t $s 2>&1 | grep -E 'done|Error|File'; done; done; echo ALLDONE
