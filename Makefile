.PHONY: dev backend frontend install

dev: ## Start backend + frontend dev servers together (Ctrl-C stops both)
	@trap 'kill 0' INT; \
	$(MAKE) backend & \
	$(MAKE) frontend & \
	wait

backend: ## Start the FastAPI dev server on :8000
	cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

frontend: ## Start the Vite dev server on :5173
	cd frontend && npm run dev

install: ## Install all dependencies
	cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
	cd frontend && npm install
