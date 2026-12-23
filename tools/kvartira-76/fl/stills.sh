#!/bin/bash
# the ten pictures for the page, after the light is ready
cd "$(dirname "$0")"
until grep -q ALLDONE bake.log; do sleep 5; done
EXP=1.3 TH=4 ../bv/bin/python scene.py jp day 56 1440 liv kit b05 b03 stu bath nook hall
EXP=0.9 TH=4 ../bv/bin/python scene.py jp eve 56 1440 liv2 b05b
echo STILLSDONE
