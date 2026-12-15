FROM node:22-alpine

# Install system dependencies required for canvas and PDF splitting (poppler-utils, qpdf)
RUN apk add --no-cache \
    build-base \
    g++ \
    cairo-dev \
    pango-dev \
    giflib-dev \
    jpeg-dev \
    pixman-dev \
    pangomm-dev \
    libjpeg-turbo-dev \
    freetype-dev \
    fontconfig-dev \
    python3 \
    make \
    pkgconfig \
    poppler-utils \
    qpdf

# Set the working directory
WORKDIR /app

# Copy package.json and package-lock.json
COPY package*.json ./

# Install dependencies
RUN npm install

# Build argument to invalidate cache on new commits
ARG CACHE_BUST

# Copy the rest of the application code
COPY . . 

# Ensure persistent logs directory exists
RUN mkdir -p /app/logs

# Declare volume for logs persistence
VOLUME ["/app/logs"]

# Expose the port the app runs on
EXPOSE 6002

# Start the application
CMD ["node", "server.js"]