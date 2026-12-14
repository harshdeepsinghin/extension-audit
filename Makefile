.PHONY: install seed dev-api dev-web test lint build docker-up docker-down

install:
	python3 -m venv .venv
	.venv/bin/pip install -r backend/requirements-dev.txt
	cd frontend && npm ci --legacy-peer-deps

seed:
	PYTHONPATH=backend .venv/bin/python backend/app/seed.py

dev-api:
	PYTHONPATH=backend .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

dev-web:
	cd frontend && npm run dev

test:
	.venv/bin/python -m pytest

lint:
	cd frontend && npm run lint

build:
	cd frontend && npm run build

docker-up:
	docker compose up --build

docker-down:
	docker compose down
