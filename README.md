# uJayden's Hub

Welcome to the repository for **[hub.ujayden.com](https://hub.ujayden.com)**! This serves as a personal web hub, featuring an under-construction landing page and a dedicated Identity V profile page.

## Features

*   **Landing Page** (`index.html`): An under-construction landing page with links to the main site and service status.
*   **Identity V Profile** (`identityv.html`): A dynamic, multi-language (EN, ZH-TW, ZH-CN, JA) profile page with theme switching (Auto/Light/Dark), settings modal, player statistics, server details, an interactive map powered by Leaflet, and image previews using GLightbox.
*   **404 Error Page** (`404.html`): Custom Not Found page.

## Tech Stack

*   **Core**: HTML5, CSS3, Vanilla JavaScript
*   **Styling & UI**: [Tailwind CSS v4](https://tailwindcss.com/), [DaisyUI](https://daisyui.com/)
*   **Icons**: [Tabler Icons](https://tabler.io/icons)
*   **Libraries**:
    *   [GLightbox](https://biomac.github.io/glightbox/) - For responsive image overlays.
    *   [Leaflet.js](https://leafletjs.com/) - For interactive maps.

## Repository Structure

```text
├── error_pages/        # Custom error page resources (404.html, Montserrat.woff2)
├── idv_assets/         # Styles, scripts, localized JSON, and images for identityv.html
├── libraries/          # Local vendor libraries (GLightbox, Leaflet)
├── index.html          # Main landing page (Under Construction)
├── identityv.html      # Main Identity V profile page
├── 404.html            # Custom 404 Not Found page
├── package.json        # Node dependencies (Tailwind CSS, PostCSS, DaisyUI)
└── README.md           # Project documentation
```

## Getting Started

Since this is a static website, you can serve it locally using any basic web server (e.g., VS Code's **Live Server** extension, Python's `http.server`, or Node's `http-server`).

### Prerequisites

To make modifications to the styling, you will need [Node.js](https://nodejs.org/) installed to run the Tailwind CSS compiler.

### Installation & Development

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/ujayden/profile.git
    cd profile
    ```

2.  **Install dependencies:**
    This will install Tailwind CSS, DaisyUI, and other PostCSS related dependencies.
    ```bash
    npm install
    ```

3.  **Compile Tailwind CSS:**
    You can use the Tailwind CLI to watch for changes and compile your CSS.
    ```bash
    npx @tailwindcss/cli -i ./idv_assets/styles.css -o ./idv_assets/styles_tailwind.css --watch
    ```

4.  **Run a local server:**
    Open the directory in VS Code and start **Live Server**, or run:
    ```bash
    npx http-server -c-1
    ```
