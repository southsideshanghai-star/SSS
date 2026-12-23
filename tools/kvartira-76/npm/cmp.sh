#!/bin/bash
# cmp.sh <style> <day|eve> ids...   viewer (left) against Cycles (right)
cd "$(dirname "$0")"; st=$1; md=$2; shift 2; e=0; [ $md = eve ] && e=1
ACC=3 timeout 110 node shot.cjs ../fl/r/k_ 560 347 1 style:$st eve:$e "$@" 2>&1 | grep -v -E "ReadPixels|ms|404"; f=""
for i in "$@"; do f="$f ../fl/r/k_$i.jpg ../fl/r/${st}_${md}_v_$i.jpg"; done; ../bv/bin/python ../fl/grid.py ../fl/g.jpg 4 $f
