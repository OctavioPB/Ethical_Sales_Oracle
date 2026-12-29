#!/usr/bin/env bash
# Downloads spaCy models, retrying because the model server sometimes returns 503.
# Usage: download-spacy-models.sh <model>...
set -euo pipefail

delays=(5 15 30) # seconds to wait after each failed attempt; the fourth failure is final

for model in "$@"; do
  attempt=0
  until python -m spacy download "$model"; do
    if ((attempt == ${#delays[@]})); then
      echo "::error::Could not download $model after $((attempt + 1)) attempts"
      exit 1
    fi
    echo "Download of $model failed; retrying in ${delays[attempt]} s"
    sleep "${delays[attempt]}"
    attempt=$((attempt + 1))
  done
done
