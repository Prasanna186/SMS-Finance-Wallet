# SMS Finance Wallet — Spring Boot Modular Monolith

Confirmed production backend scaffold aligned 1:1 with the `/api/v1/*` REST contracts used by the React + TypeScript web client and planned React Native + Expo mobile app.

## Confirmed Stack

- **Backend**: Java 21 + Spring Boot 3.4 (Modular Monolith)
- **Database & Migrations**: PostgreSQL 16 + Flyway (`src/main/resources/db/migration/V1__initial_schema.sql`)
- **ORM**: Spring Data JPA / Hibernate (`ddl-auto: validate`)
- **Authentication**: Spring Security (Stateless JWT + BCrypt)
- **API Docs**: SpringDoc OpenAPI / Swagger (`/swagger-ui.html`)
- **Build & Containers**: Maven + Docker + Docker Compose

## Running Locally with Docker Compose

```bash
docker compose up --build
```

- Spring Boot API: `http://localhost:8080`
- OpenAPI Swagger UI: `http://localhost:8080/swagger-ui.html`
- PostgreSQL: `localhost:5432` (`smswallet`)
