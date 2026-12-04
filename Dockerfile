cat > Dockerfile << 'EOF'
FROM dlang2/ldc-ubuntu:latest

WORKDIR /app
COPY backend ./backend
COPY frontend ./frontend

WORKDIR /app/backend
RUN dub build --build=release --compiler=ldc2

ENV PORT=8080
EXPOSE 8080
CMD ["./sonicgenome"]
EOF