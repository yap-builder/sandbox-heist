FROM nvcr.io/nvidia/base/ubuntu:24.04
USER root
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends curl jq ca-certificates python3 \
 && rm -rf /var/lib/apt/lists/*
USER ubuntu
