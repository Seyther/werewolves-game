# Use Node.js LTS (Long Term Support) image
FROM node:18-slim

# Create and define the working directory in the container
WORKDIR /usr/src/app

# Copy package.json and package-lock.json to the working directory.
# This is done before copying the whole app to leverage Docker's layer caching.
COPY package*.json ./

# Install dependencies
RUN npm install --production

# Copy the rest of the application code
COPY . .

# Expose the port that the application listens on
EXPOSE 3000

# Define the command to run the application
CMD [ "node", "server/index.js" ]
