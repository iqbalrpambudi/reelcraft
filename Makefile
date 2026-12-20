.PHONY: feat fix refactor docs chore ship setup dev start dev-api dev-web test lint format web-build build api-types migration

# Python lives in backend/, the dashboard in frontend/
B := cd backend &&

setup:  ## Install deps and git hooks, build the dashboard, check the tools
	$(B) uv sync
	cd frontend && npm ci
	$(B) uv run pre-commit install
	$(MAKE) web-build
	$(B) uv run reelcraft doctor

dev:  ## API + Vite, both reload on change; open http://localhost:5173
	@$(MAKE) -j2 dev-api dev-web

start: web-build  ## Built dashboard + API on :8765
	$(B) uv run reelcraft serve

dev-api:  ## API with auto-reload on :8765
	$(B) uv run uvicorn reelcraft.api.app:create_app --factory --reload --port 8765

dev-web:  ## Vite dev server, proxies /api to dev-api
	cd frontend && npm run dev

test:
	$(B) uv run pytest

lint:
	$(B) uv run ruff check .
	$(B) uv run ruff format --check .
	$(B) uv run basedpyright
	$(B) uv run lint-imports
	@# models and migrations must agree; checked against a throwaway database
	$(B) REELCRAFT_DATA_DIR=$$(mktemp -d) sh -c 'uv run alembic upgrade head && uv run alembic check'
	@# web types must match the API (compares files, so unstaged regenerations pass)
	@$(MAKE) -s api-types out=$$(pwd)/frontend/.schema-check.d.ts && \
	  (diff -q frontend/.schema-check.d.ts frontend/src/api/schema.d.ts >/dev/null; rc=$$?; rm -f frontend/.schema-check.d.ts; \
	   [ $$rc -eq 0 ] || { echo "frontend/src/api/schema.d.ts is stale: run make api-types"; exit 1; })
	cd frontend && npm run lint && npm run typecheck

format:
	$(B) uv run ruff check --fix .
	$(B) uv run ruff format .

web-build:
	cd frontend && npm run build

build: web-build  ## Wheel + sdist in backend/dist/, web dashboard included
	$(B) uv build

out ?= src/api/schema.d.ts
api-types:  ## Regenerate frontend/src/api/schema.d.ts from the FastAPI app
	@tmp=$$(mktemp) && \
	(cd backend && uv run python -c "import json; from reelcraft.api.app import create_app; print(json.dumps(create_app().openapi()))") > $$tmp && \
	cd frontend && npx --yes openapi-typescript@7.13.0 $$tmp -o $(out) >/dev/null
	@# shortcut: npx-pinned generator because 7.x peers on TypeScript 5; install it once it supports TS 7

migration:  ## New migration from model changes: make migration m="add scenes"
	$(B) REELCRAFT_DATA_DIR=$$(mktemp -d) sh -c 'uv run alembic upgrade head && uv run alembic revision --autogenerate -m "$(m)"'
	$(B) uv run ruff check --fix -q src/reelcraft/storage/migrations
	$(B) uv run ruff format -q src/reelcraft/storage/migrations

# Branch + version flow (scripts/flow.py): `make feat n=pipeline-runner`, then `make ship`
feat fix refactor docs chore:  ## New branch from main: make feat n=<kebab-name>
	@python3 scripts/flow.py start $@ $(n)

ship:  ## lint + test, squash merge into main, bump version, tag: make ship [m="feat(x): ..."] [major=1]
	@python3 scripts/flow.py ship $(if $(m),-m "$(m)") $(if $(major),--major)
