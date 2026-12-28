#!/bin/sh
# Start llama-server for SightLine. Prints nothing; waits until healthy.
cd "$(dirname "$0")" || exit 1
export LD_LIBRARY_PATH="$PWD/bin/llama-b13753"
MODEL=${SIGHTLINE_MODEL:-models/VisionPsy2-850M-q4_k_m-imat.gguf}
MMPROJ=${SIGHTLINE_MMPROJ:-models/mmproj-VisionPsy2-850M-q8.gguf}
nohup ./bin/llama-b13753/llama-server -m "$MODEL" --mmproj "$MMPROJ" --host 127.0.0.1 --port 8099 -t 1 -c 4096 --no-warmup -np 1 > /tmp/sightline-server.log 2>&1 &
i=0
while [ $i -lt 60 ]; do
  i=$((i+1)); sleep 1
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8099/health 2>/dev/null)
  [ "$code" = "200" ] && { echo "server healthy after ${i}s"; exit 0; }
done
echo "server failed to start"; tail -5 /tmp/sightline-server.log; exit 1
