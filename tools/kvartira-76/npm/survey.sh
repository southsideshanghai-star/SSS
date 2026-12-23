#!/bin/bash
# survey.sh <prefix> [style: eve: args...]  all rooms without the controls, two browsers
cd "$(dirname "$0")"; pre=$1; shift
export ACC=${ACC:-3}
(timeout 100 node shot.cjs ../fl/r/$pre 760 470 1 "$@" liv tv kit bay kid desk 2>&1 | grep -v -E "ReadPixels|ms|404" & timeout 100 node shot.cjs ../fl/r/$pre 760 470 1 "$@" par nook ens bath hall bal 2>&1 | grep -v -E "ReadPixels|ms|404"; wait)
../bv/bin/python ../fl/grid.py ../fl/g.jpg 3 ../fl/r/${pre}{liv,tv,kit,bay,kid,desk,par,nook,ens,bath,hall,bal}.jpg
