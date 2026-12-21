FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY index.js ./
ENV DFP_API_KEY=glama-introspection-only
ENTRYPOINT ["node", "index.js"]
