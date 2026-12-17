# One container: the Angular app is built and bundled into the Spring Boot server,
# so the screens and the API share one address (no CORS setup needed).

# 1) Build the Angular frontend
FROM node:22-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npx ng build --configuration production

# 2) Build the Spring Boot backend with the frontend inside it
FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /app
COPY backend/pom.xml ./
RUN mvn -q -B dependency:go-offline
COPY backend/src ./src
COPY --from=frontend /app/dist/frontend/browser/ ./src/main/resources/static/
RUN mvn -q -B package -DskipTests

# 3) Small runtime image
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY --from=backend /app/target/ride-tracker-backend-*.jar app.jar
# Fit comfortably in a 512 MB free-tier instance
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC -Xss512k"
EXPOSE 8080
CMD ["java", "-jar", "app.jar"]
