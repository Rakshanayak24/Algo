FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN DATABASE_URL="postgresql://pariksha:pariksha@localhost:5432/pariksha?schema=public" npx prisma generate
EXPOSE 3000 5173
