FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN apk add --no-cache python3 make g++ && npm ci --omit=dev || npm install --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
