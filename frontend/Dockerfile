FROM node:20-alpine

WORKDIR /workspace

COPY package.json package-lock.json* ./
RUN npm install --legacy-peer-deps

COPY . .

# Set environment variable for build time
ENV NEXT_PUBLIC_API_URL=http://localhost:8000
RUN npm run build

EXPOSE 3000

CMD ["npm", "run", "start"]
