FROM node:22-alpine AS base
WORKDIR /app

# Install dependencies (including devDependencies needed for Vite build + tsx runtime)
COPY package.json package-lock.json* ./
RUN npm install

# Copy application source and build production SPA bundle
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
