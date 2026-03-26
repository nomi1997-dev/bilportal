#!/bin/zsh

cd "/Users/naumanhamid/Desktop/WEBPG2.0" || exit 1

npm run dev &
SERVER_PID=$!

sleep 3
open "http://localhost:3000"

wait $SERVER_PID
