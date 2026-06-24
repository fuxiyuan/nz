yum install -y gcc gcc-c++ make

CGO_ENABLED=1 GOOS=linux GOARCH=amd64 go build -o app ./cmd/dashboard