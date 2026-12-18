<div align="center">

# cardcase

Track your gift cards 🎁 and flight credits ✈️.

Visit **[cardcase.app](https://cardcase.app)** to sign up or try the demo.

![React](https://img.shields.io/badge/React-087EA4?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Django](https://img.shields.io/badge/Django-092E20?style=flat-square&logo=django&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Render](https://img.shields.io/badge/Render-46E3B7?style=flat-square&logo=render&logoColor=black)

![cardcase's desktop accounts, desktop transactions, mobile accounts, and mobile transactions pages](docs/images/readme.gif)

</div>

## Development

- This project uses [Make](https://www.gnu.org/software/make/) for local setup.
- The backend uses [uv](https://docs.astral.sh/uv/) for package management and [Docker](https://www.docker.com/) for local Postgres.
- The frontend uses the [pnpm](https://pnpm.io/) package manager. 

### Environment Setup

From the repo's root, set up both the backend and the web frontend:

```
make setup
```

Or set up just one:

```
make setup-backend
make setup-web
```

Seed the database

```
uv run --directory backend manage.py seed_dev --email you@example.com
```

Start the Django server

```
make dev-backend
```

Start the web dev server

```
make dev-web
```

### Git Hooks

To install a pre-commit hook that lints and formats staged files on each commit, for both the backend and the web frontend, run from the repo root:

```
uv run --project backend pre-commit install
```

