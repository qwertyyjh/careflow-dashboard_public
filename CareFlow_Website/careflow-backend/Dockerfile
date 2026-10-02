FROM node:22-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY private-media ./private-media

ENV NODE_ENV=production
EXPOSE 8080

CMD ["npm", "start"]
