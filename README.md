# APIForge — API Development Studio

APIForge is a local-first API development, testing, and debugging environment designed for developers who need a powerful workspace to build, inspect, validate, and document HTTP APIs.

It brings request construction, response inspection, environment management, automated testing, mock endpoints, and API documentation into one integrated development studio.

## Features

### Request Builder
- Send GET, POST, PUT, PATCH, and DELETE requests.
- Configure request URLs.
- Add custom headers.
- Manage query parameters.
- Configure authentication.
- Create JSON, text, and form-based request bodies.
- Support request timeouts.
- Import cURL commands.

### Response Inspector
- Inspect response status codes.
- View response headers.
- Display response bodies.
- Format and explore JSON responses.
- View response timing.
- Analyze response sizes.
- Highlight JSON syntax.
- Copy response data.

### Authentication
- Basic authentication.
- Bearer token authentication.
- API key authentication.
- Custom authentication headers.
- Environment-based credentials.

### Collections and Environments
- Organize requests into collections.
- Create reusable request groups.
- Configure multiple environments.
- Manage environment variables.
- Switch between development, testing, and production configurations.
- Save request history locally.

### Automated API Testing
- Create custom response assertions.
- Validate status codes.
- Check response headers.
- Validate JSON properties.
- Test response time thresholds.
- Run collections of requests.
- View test results and reports.

### Mock Server
- Create mock API endpoints.
- Configure response status codes.
- Define response headers and JSON bodies.
- Simulate different API responses.
- Test frontend applications without a live backend.

### API Documentation
- Import OpenAPI specifications.
- Display API endpoints and methods.
- Explore request and response schemas.
- Generate documentation from supported API definitions.
- Export documentation.

### Developer Utilities
- JSON formatter and validator.
- cURL generator.
- cURL importer.
- Request history.
- Response comparison.
- API performance overview.
- Export and import collections.

## Technology Stack

- Python
- Django
- Flask for optional mock API services
- HTML5
- CSS3
- JavaScript
- HTTPX
- Requests
- JSON
- OpenAPI
- Local JSON file storage
- Browser LocalStorage and IndexedDB

## Architecture

APIForge uses Django as its primary application framework and Flask for optional isolated mock API services.

The frontend provides an interactive API workspace, while Python handles request execution, validation, testing, and mock endpoint management.

Projects, collections, environments, and history are stored locally using JSON files and browser storage. No database server is required.

## Security

- TLS certificate verification enabled by default.
- Protect environment secrets and authentication tokens.
- Avoid storing sensitive credentials in request logs.
- Validate and sanitize user-provided URLs.
- Apply SSRF protections to outbound requests.
- Restrict access to local files.
- Keep mock services isolated.
- Do not expose mock servers publicly by default.

## Privacy and Storage

- No external AI APIs.
- No API keys required for the application itself.
- No mandatory cloud services.
- No database server.
- Local project and collection storage.
- User-controlled import and export.

## Getting Started

Clone the repository:

```bash
git clone https://github.com/yourusername/apiforge.git
cd apiforge
```

Create a virtual environment:

```bash
python -m venv venv
```

Activate it:

Windows:

```bash
venv\Scripts\activate
```

Linux/macOS:

```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Run the application:

```bash
python manage.py runserver
```

Open:

```text
http://127.0.0.1:8000/
```

## Project Goals

APIForge aims to provide developers with a complete local API development environment that simplifies request testing, debugging, automation, documentation, and mock API creation.

## License

This project is intended for educational and development purposes. Add your chosen license before distributing the repository.
