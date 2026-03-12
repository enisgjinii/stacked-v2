from __future__ import annotations

from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, StyleSheet1, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    ListFlowable,
    ListItem,
    PageBreak,
    Paragraph,
    Preformatted,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parent.parent
OUTPUT_DIR = ROOT / "output" / "pdf"
OUTPUT_PATH = OUTPUT_DIR / "stacked-system-report.pdf"


def build_styles() -> StyleSheet1:
    styles = getSampleStyleSheet()
    styles.add(
        ParagraphStyle(
            name="ReportTitle",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=24,
            leading=30,
            textColor=colors.HexColor("#1f2937"),
            alignment=TA_CENTER,
            spaceAfter=10,
        )
    )
    styles.add(
        ParagraphStyle(
            name="ReportSubtitle",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=10,
            leading=14,
            textColor=colors.HexColor("#4b5563"),
            alignment=TA_CENTER,
            spaceAfter=18,
        )
    )
    styles.add(
        ParagraphStyle(
            name="SectionHeading",
            parent=styles["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=15,
            leading=20,
            textColor=colors.HexColor("#0f172a"),
            spaceBefore=10,
            spaceAfter=8,
        )
    )
    styles.add(
        ParagraphStyle(
            name="SubHeading",
            parent=styles["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=11,
            leading=15,
            textColor=colors.HexColor("#1e3a8a"),
            spaceBefore=6,
            spaceAfter=4,
        )
    )
    styles.add(
        ParagraphStyle(
            name="Body",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=9.5,
            leading=13.5,
            alignment=TA_JUSTIFY,
            textColor=colors.HexColor("#1f2937"),
            spaceAfter=6,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BodySmall",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=8.5,
            leading=12,
            alignment=TA_LEFT,
            textColor=colors.HexColor("#374151"),
            spaceAfter=5,
        )
    )
    styles.add(
        ParagraphStyle(
            name="Caption",
            parent=styles["Italic"],
            fontName="Helvetica-Oblique",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#6b7280"),
            alignment=TA_LEFT,
            spaceAfter=6,
        )
    )
    styles.add(
        ParagraphStyle(
            name="CodeBlock",
            fontName="Courier",
            fontSize=7.2,
            leading=9,
            textColor=colors.HexColor("#111827"),
            backColor=colors.HexColor("#f3f4f6"),
            borderPadding=8,
            borderColor=colors.HexColor("#d1d5db"),
            borderWidth=0.5,
            borderRadius=4,
            leftIndent=0,
            rightIndent=0,
            spaceAfter=8,
        )
    )
    return styles


def header_footer(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor("#d1d5db"))
    canvas.setFillColor(colors.HexColor("#6b7280"))
    canvas.setLineWidth(0.5)
    canvas.line(doc.leftMargin, A4[1] - 18 * mm, A4[0] - doc.rightMargin, A4[1] - 18 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.drawString(doc.leftMargin, A4[1] - 14 * mm, "STACKED System Report")
    canvas.drawRightString(A4[0] - doc.rightMargin, 12 * mm, f"Page {doc.page}")
    canvas.restoreState()


def section_title(text: str, styles: StyleSheet1):
    return Paragraph(text, styles["SectionHeading"])


def subsection(text: str, styles: StyleSheet1):
    return Paragraph(text, styles["SubHeading"])


def p(text: str, styles: StyleSheet1):
    return Paragraph(text, styles["Body"])


def small(text: str, styles: StyleSheet1):
    return Paragraph(text, styles["BodySmall"])


def bullets(items: list[str], styles: StyleSheet1):
    return ListFlowable(
        [
            ListItem(Paragraph(item, styles["Body"]), leftIndent=10)
            for item in items
        ],
        bulletType="bullet",
        leftPadding=16,
        bulletFontName="Helvetica",
        bulletFontSize=8,
    )


def striped_table(data, col_widths, styles: StyleSheet1, header_background="#e5e7eb", body_background="#ffffff"):
    wrapped = []
    for row_index, row in enumerate(data):
        wrapped_row = []
        for cell in row:
            text = str(cell)
            style = styles["BodySmall"] if row_index > 0 else ParagraphStyle(
                "TableHeader",
                parent=styles["BodySmall"],
                fontName="Helvetica-Bold",
                textColor=colors.HexColor("#111827"),
                alignment=TA_LEFT,
            )
            wrapped_row.append(Paragraph(text, style))
        wrapped.append(wrapped_row)

    table = Table(wrapped, colWidths=col_widths, repeatRows=1)
    style = TableStyle(
        [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(header_background)),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#111827")),
            ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor(body_background)),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]
    )
    for row_index in range(1, len(data)):
        if row_index % 2 == 0:
            style.add("BACKGROUND", (0, row_index), (-1, row_index), colors.HexColor("#f8fafc"))
    table.setStyle(style)
    return table


def add_spacer(story, height=5):
    story.append(Spacer(1, height * mm))


def mermaid_block(code: str, styles: StyleSheet1):
    return Preformatted(code.strip(), styles["CodeBlock"])


def build_story():
    styles = build_styles()
    story = []
    generated_at = datetime.now().strftime("%B %d, %Y")

    story.append(Spacer(1, 28 * mm))
    story.append(Paragraph("STACKED App System Report", styles["ReportTitle"]))
    story.append(
        Paragraph(
            "Detailed operational report covering the full customer journey, admin dashboard, data flow, 3D rendering pipeline, "
            "Shopify integration, persistence model, and supporting operational jobs.",
            styles["ReportSubtitle"],
        )
    )
    story.append(
        Paragraph(
            f"Generated from the current codebase on {generated_at}",
            styles["ReportSubtitle"],
        )
    )
    story.append(Spacer(1, 12 * mm))

    summary_data = [
        ["Area", "What it covers"],
        ["Customer experience", "Loads charms, restores previous or shared selections, renders a 3D bracelet, supports mobile and desktop workflows, and sends the final selection to cart."],
        ["Admin experience", "Shows a Shopify product inventory view focused on model coverage, missing 3D assets, duplicate model reuse, and search/filter tools for operational review."],
        ["System services", "Handles Shopify product fetching, data normalization, share-link generation, local device persistence, theme embedding, and token-based operational maintenance."],
    ]
    story.append(striped_table(summary_data, [42 * mm, 125 * mm], styles))
    add_spacer(story, 6)

    story.append(section_title("1. Executive Summary", styles))
    story.append(
        p(
            "The STACKED app is a dual-mode React application. In customer mode it acts as a product configurator for a six-slot bracelet, allowing shoppers to choose charms, preview the final composition in a live 3D scene, share the exact configuration by URL, persist work on the current device, and add the chosen selection to Shopify cart flows. In admin mode it switches to an inventory dashboard that audits Shopify products and their 3D model coverage.",
            styles,
        )
    )
    story.append(
        p(
            "The solution is designed so the same core configurator can run in a standalone web app and inside a Shopify theme extension. The storefront embedding path adds lazy mounting, cart handoff, asset copying, and operational token refresh support, which makes the implementation both customer-facing and production-maintainable.",
            styles,
        )
    )

    story.append(section_title("2. Business Goals Covered by the App", styles))
    story.append(
        bullets(
            [
                "Give customers a simple way to build a personalized charm bracelet with up to six positions.",
                "Provide immediate visual confidence through a real-time 3D preview tied directly to the current slot selection.",
                "Preserve customer progress by saving the current stack on the device and by encoding the stack into the URL.",
                "Support sharing and collaboration by turning a completed stack into a reusable deep link.",
                "Support multiple Shopify deployment contexts: standalone app usage, embedded iframe flows, and theme extension mounting.",
                "Give operators and merchandisers an admin dashboard for monitoring which Shopify products have usable 3D models and which do not.",
                "Support day-to-day operational work around tokens, model inspection, mesh renaming, and theme asset packaging.",
            ],
            styles,
        )
    )

    story.append(section_title("3. Runtime Modes and Entry Points", styles))
    story.append(subsection("3.1 Main app routing", styles))
    story.append(
        p(
            "The root application checks whether it is running inside a Shopify admin context. If admin indicators are present in the URL or referrer, the app opens the inventory dashboard. Otherwise it opens the customer configurator. This is the first major decision point in the product and explains why the same deployment can serve both operational and shopper use cases.",
            styles,
        )
    )
    runtime_data = [
        ["Entry point", "Purpose"],
        ["src/main.tsx", "Bootstraps the standalone React application."],
        ["src/App.tsx", "Chooses between admin dashboard mode and customer configurator mode."],
        ["src/shopify/theme-entry.tsx", "Lazy-mounts the configurator inside storefront theme roots when they approach the viewport."],
        ["src/shopify/theme-app.tsx", "Reads theme config and bridges selections into Shopify cart requests on the storefront."],
    ]
    story.append(striped_table(runtime_data, [48 * mm, 119 * mm], styles))
    add_spacer(story, 4)
    story.append(subsection("3.2 Customer mode", styles))
    story.append(
        p(
            "Customer mode centers around MaterialConfigurator. It orchestrates charm loading, state history, selected-slot focus, the desktop and mobile layouts, the 3D scene, sharing, reset confirmation, persistence, and cart submission.",
            styles,
        )
    )
    story.append(subsection("3.3 Admin mode", styles))
    story.append(
        p(
            "Admin mode centers around AdminModelsInventory. It fetches the same Shopify product dataset but presents it as an operational dashboard, with counts for product coverage, formats, missing models, duplicates, search, and filtering. This makes the product useful not only for customers but also for internal asset governance.",
            styles,
        )
    )

    story.append(section_title("4. End-to-End Customer Process", styles))
    journey_rows = [
        ["Step", "What happens"],
        ["1. App opens", "The app loads the charm catalog from Shopify and determines whether the visitor sees the desktop or mobile experience."],
        ["2. Existing state is restored", "The configurator first tries to rebuild the stack from a shared URL. If no share data exists, it tries local device storage. If neither exists, it starts empty."],
        ["3. Customer chooses a slot", "One of six bracelet positions becomes the active target for the next charm assignment."],
        ["4. Customer browses charms", "The catalog can be searched and filtered by category. Each card shows imagery, name, and price."],
        ["5. Customer adds or replaces a charm", "The active slot is updated, the selected slot may advance to the next empty position, and the 3D viewer re-renders the bracelet."],
        ["6. Customer refines the stack", "They can remove charms, swap positions, undo, redo, rotate the model, zoom, switch front/back view, or reset the camera."],
        ["7. State is kept in sync", "Every meaningful state change is written to local storage and reflected back into the URL so the current build remains recoverable and shareable."],
        ["8. Customer decides next action", "They can keep editing, share the stack, reset the stack, or add the selected charms to Shopify cart."],
    ]
    story.append(striped_table(journey_rows, [18 * mm, 149 * mm], styles))

    story.append(section_title("5. Data Acquisition and Normalization", styles))
    story.append(subsection("5.1 Shopify product source", styles))
    story.append(
        p(
            "The client-side charm loader uses the /api/shopify/products endpoint as its canonical product feed. That endpoint talks to Shopify GraphQL, paginates through the full product catalog, extracts product, media, variant, and image information, and returns a normalized JSON payload back to the frontend.",
            styles,
        )
    )
    story.append(subsection("5.2 Authentication model", styles))
    story.append(
        p(
            "The server route can use either a static Shopify admin token or a client-credentials flow derived from SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET. This gives the project two operational modes: fixed-token simplicity or renewable credentials for longer-running environments.",
            styles,
        )
    )
    story.append(subsection("5.3 Product to charm mapping", styles))
    story.append(
        p(
            "Each Shopify product is converted into a Charm record. During this transformation the code selects the most appropriate model source, derives pricing from variants, infers stock status, normalizes image URLs, chooses a category from tags or product type, and captures the best available variant ID for cart usage.",
            styles,
        )
    )
    charm_table = [
        ["Normalized field", "How it is derived"],
        ["id", "Built from the Shopify handle or product ID and prefixed for app use."],
        ["shopify_product_id", "Uses the product handle or fallback identifier for sharing and lookup."],
        ["shopify_variant_id", "Uses the first available variant, or the first variant if no available one exists."],
        ["model_url", "Prefers GLB, then USDZ, then any available 3D source, then a metafield fallback."],
        ["thumbnail_url", "Uses featured image or first gallery image, with a placeholder if missing."],
        ["category", "Tries explicit category/filter tags first, then product type, then first tag, then a final fallback."],
        ["price", "Uses the minimum finite variant price."],
        ["in_stock", "Uses product-level availability if present, otherwise variant availability."],
    ]
    story.append(striped_table(charm_table, [45 * mm, 122 * mm], styles))

    story.append(section_title("6. State Model and Configuration History", styles))
    story.append(
        p(
            "The configurator uses a reducer-driven history state built around three buckets: past, present, and future. This allows the app to support a proper undo and redo model rather than treating the screen as a stateless form. The present state contains the six slots and the currently selected slot, while past and future snapshots power history navigation.",
            styles,
        )
    )
    state_table = [
        ["Action", "Effect on the configuration"],
        ["hydrate", "Replaces current state with a restored snapshot and clears history stacks."],
        ["select_slot", "Moves focus to another slot without changing charm assignments."],
        ["assign_charm", "Places the chosen charm into the active slot and usually advances focus to the next empty slot."],
        ["remove_charm", "Clears the specified slot and focuses that position."],
        ["swap_slots", "Exchanges the charm assignments between two positions and focuses the drop target."],
        ["reset", "Returns the configurator to a brand new empty six-slot snapshot."],
        ["undo", "Moves one snapshot backward from past into present and shifts the current present into future."],
        ["redo", "Moves one snapshot forward from future back into present and stores the prior present in past."],
    ]
    story.append(striped_table(state_table, [30 * mm, 137 * mm], styles))
    story.append(
        p(
            "A reset action on desktop and mobile now goes through a confirmation step before dispatching the reducer reset. This protects customers from accidental data loss while keeping the internal state transition simple and consistent.",
            styles,
        )
    )

    story.append(section_title("7. Desktop and Mobile Experience", styles))
    story.append(subsection("7.1 Layout decision", styles))
    story.append(
        p(
            "A media query at 899 pixels determines whether the user sees the mobile configurator shell or the desktop shell. Both experiences share the same core state and data model, but they present different interaction surfaces around that shared logic.",
            styles,
        )
    )
    ui_table = [
        ["Experience", "Key behavior"],
        ["Desktop", "Uses a split layout with the builder and 3D viewer on one side and the catalog on the other. It supports full-view mode, a vertical viewer tool rail, slot thumbnails, and direct reset/share/cart controls."],
        ["Mobile", "Uses a compressed header, collapsible sections, a dedicated full-screen viewer overlay, icon-based actions, a reset confirmation modal, and touch-friendly charm cards."],
    ]
    story.append(striped_table(ui_table, [28 * mm, 139 * mm], styles))
    story.append(subsection("7.2 Catalog interactions", styles))
    story.append(
        p(
            "The charm browser supports text search and category filtering. Search matches against charm names and descriptions. Category chips are derived dynamically from the currently loaded catalog, which means the UI automatically adapts as new Shopify products or categories appear.",
            styles,
        )
    )
    story.append(subsection("7.3 Slot interactions", styles))
    story.append(
        p(
            "Customers can click a slot to focus it, add a charm into that active slot, remove a charm directly from a filled slot, and on desktop drag a charm from one slot to another to swap positions. The selected state remains synchronized with the live 3D view so the viewer always reflects the active editing target.",
            styles,
        )
    )

    story.append(section_title("8. 3D Rendering and Viewer Control Pipeline", styles))
    story.append(
        p(
            "The 3D scene is powered by React Three Fiber and Drei. The band model and all selected charm models are loaded as GLTF assets. Each bracelet position is a pre-defined mount point with its own position, quaternion, and normal offset so charms appear attached to the correct place on the bracelet.",
            styles,
        )
    )
    viewer_table = [
        ["Viewer capability", "How it works"],
        ["Band rendering", "Loads a default GLB bracelet model, centers it, rescales it to fit the scene, and applies material enhancements for metal presentation."],
        ["Charm mounting", "Loads each charm model, computes mount basis transforms, scales it to a target width, and places it onto one of six bracelet slots."],
        ["Special orientation handling", "Cherry and tennis-racket charms receive a special angle adjustment to correct orientation on the bracelet."],
        ["Animated placement", "Newly mounted charms animate into position using a travel and scale easing effect."],
        ["Empty slot markers", "Unfilled positions display a small marker and invisible hit target so users can select empty slots directly from the 3D scene."],
        ["Camera selection behavior", "Selecting a slot nudges the camera toward the front or back half of the bracelet depending on slot placement."],
        ["Viewer commands", "Separate command versions trigger front view, back view, zoom in, zoom out, and camera reset behavior."],
        ["Performance tuning", "Mobile uses lower contact-shadow resolution than desktop, reducing cost while preserving visual fidelity."],
    ]
    story.append(striped_table(viewer_table, [38 * mm, 129 * mm], styles))
    story.append(
        p(
            "The viewer also contains OrbitControls with damping, zoom limits, and optional auto-rotation. This makes the 3D model feel polished and interactive without requiring any customer knowledge of 3D software concepts.",
            styles,
        )
    )

    story.append(section_title("9. Persistence, Deep Linking, and Sharing", styles))
    story.append(
        p(
            "Persistence is one of the most important parts of the configurator because it protects work-in-progress. The current present snapshot is serialized into browser localStorage and also reflected into the page URL. This means the same configuration can survive page reloads and can also be shared externally.",
            styles,
        )
    )
    persistence_table = [
        ["Mechanism", "Purpose"],
        ["Local storage", "Keeps the most recent customer configuration on the current device."],
        ["URL query string", "Encodes the selected slot assignments into a shareable stack token."],
        ["Share base resolution", "Uses either an explicit base parameter, a parent-page referrer, or the current location to build a public share URL."],
        ["Missing charm notice", "If a shared URL references charms that no longer exist, the app restores what it can and displays a notice about missing items."],
        ["Clipboard and native share", "Uses navigator.share when available, otherwise copies to clipboard and can also post the share URL to a parent frame."],
    ]
    story.append(striped_table(persistence_table, [38 * mm, 129 * mm], styles))

    story.append(section_title("10. Cart Submission Flows", styles))
    story.append(
        p(
            "The project supports two distinct cart paths. The first is a direct Shopify storefront path when the configurator is mounted with an addSelectionToCart implementation. The second is an iframe-compatible parent messaging path used when the configurator must ask an outer storefront page to perform the cart operation.",
            styles,
        )
    )
    cart_table = [
        ["Flow", "Details"],
        ["Direct Shopify storefront cart", "The theme app groups identical variant IDs, attaches line-item properties describing the stack, posts items to /cart/add.js, and optionally redirects to the cart page."],
        ["Parent iframe cart bridge", "The configurator builds a list of item requests, posts a typed add-to-cart message to the parent window, waits for a correlated result message, and handles timeout or error outcomes."],
        ["Validation", "If selected charms are missing variant IDs they are either skipped with a recorded error or the action fails with a clear customer-facing message."],
        ["Metadata carried with cart items", "Line item properties include charm name, internal charm ID, selection summary, selection count, slot positions, thumbnail URL, model URL, and when available the shareable builder link."],
    ]
    story.append(striped_table(cart_table, [42 * mm, 125 * mm], styles))

    story.append(section_title("11. Shopify Theme Embedding and Storefront Delivery", styles))
    story.append(
        p(
            "The theme entry file mounts the configurator lazily using IntersectionObserver. This avoids paying the full app startup cost until the component is close to visible on the page. Once visible, the theme app module is imported and the configurator is rendered inside the theme root.",
            styles,
        )
    )
    story.append(
        p(
            "The theme app reads a JSON configuration blob from a script tag, then supplies the configurator with theme-specific behavior such as cart redirection and direct cart submission. This keeps the main configurator portable while allowing the theme layer to define storefront-specific behavior.",
            styles,
        )
    )

    story.append(section_title("12. Admin Dashboard Process", styles))
    story.append(
        p(
            "The admin dashboard uses the same product feed but applies a very different lens. Instead of presenting charms for sale, it measures operational quality: how many products exist, how many have models, which formats are being used, which products are missing models, and whether the same model URL is reused across multiple products.",
            styles,
        )
    )
    admin_table = [
        ["Admin feature", "Purpose"],
        ["Coverage counters", "Summarize total products, products with models, products without models, and model coverage percentage."],
        ["Format summary", "Shows how many models are GLB, USDZ, or other formats."],
        ["Duplicate model detection", "Highlights model URLs used by multiple products so the team can review possible reuse or asset mistakes."],
        ["Missing products list", "Highlights products that still need 3D assets."],
        ["Search and status filters", "Help the team isolate products with models, without models, or matching a specific handle/title/search term."],
    ]
    story.append(striped_table(admin_table, [38 * mm, 129 * mm], styles))

    story.append(section_title("13. Error Handling and Resilience", styles))
    story.append(
        bullets(
            [
                "If Shopify products fail to load, the app shows an empty state and stores an error message instead of crashing the interface.",
                "If a shared URL references removed products, the app restores the remaining valid items and clearly reports how many referenced charms are unavailable.",
                "If native share is unavailable, the app falls back to clipboard copy and then to parent postMessage handling.",
                "If a cart action is attempted outside an allowed context, the app returns a user-readable error instead of silently failing.",
                "If parent-frame cart confirmation never arrives, the request times out after 15 seconds and reports the failure.",
                "If 3D rendering fails for a selected item, the render error boundary falls back to a 2D preview instead of losing the whole page.",
                "If Shopify environment variables are missing on the server route, the API returns a structured error response for easier debugging.",
            ],
            styles,
        )
    )

    story.append(section_title("14. Operational Jobs and Maintenance Scripts", styles))
    story.append(
        p(
            "The repository includes several supporting jobs that are important to production readiness. These are not customer features, but they are part of the overall app process because they keep Shopify credentials current, package assets into the theme extension, and support 3D asset hygiene.",
            styles,
        )
    )
    jobs_table = [
        ["Script or job", "Role in the system"],
        ["npm run dev", "Runs the Vite development server for local app work."],
        ["npm run build", "Builds the standalone application bundle."],
        ["npm run build:theme-extension", "Cleans old extension assets, builds the theme bundle, and copies required models/images into the extension asset directory."],
        ["npm run shopify:token-test", "Validates that Shopify client-credentials token generation works."],
        ["npm run token:refresh", "Fetches a new admin token and writes it back to the local .env file."],
        ["npm run token:refresh:vercel", "Refreshes the token, updates the Vercel production environment variable, and triggers a production redeploy."],
        ["npm run lint", "Runs ESLint across the project."],
        ["npm run typecheck", "Runs TypeScript without emitting build output."],
        ["npm run glb:inspect", "Inspects every GLB in the final charms directory and produces a machine-readable report and rename template."],
        ["npm run glb:rename", "Applies mesh and node rename maps to GLB files and writes cleaned output files."],
        ["launchd plist job", "Schedules the token refresh script roughly every 23 hours so the Shopify access token stays fresh in long-lived environments."],
    ]
    story.append(striped_table(jobs_table, [45 * mm, 122 * mm], styles))

    story.append(section_title("15. Files and Responsibilities", styles))
    files_table = [
        ["File", "Primary responsibility"],
        ["src/App.tsx", "Chooses between admin and customer runtime modes."],
        ["src/components/MaterialConfigurator.tsx", "Owns configurator state, sharing, persistence, cart preparation, desktop UI, and mobile handoff."],
        ["src/components/MobileMaterialConfigurator.tsx", "Mobile-specific builder layout and viewer overlays."],
        ["src/components/Scene3D.tsx", "3D bracelet rendering, slot mounting, lighting, camera control, and viewer commands."],
        ["src/hooks/useCharms.ts", "Client-side loader for Shopify-based charm data."],
        ["src/lib/shopifyCharms.ts", "Converts Shopify products into normalized charm objects."],
        ["api/shopify/products.ts", "Shopify GraphQL bridge and server-side product aggregation endpoint."],
        ["src/shopify/theme-entry.tsx", "Deferred storefront mounting for theme roots."],
        ["src/shopify/theme-app.tsx", "Shopify theme integration and direct cart submission behavior."],
        ["scripts/refresh-shopify-token.mjs", "Token renewal and optional Vercel sync process."],
        ["scripts/glb-mesh-tools.mjs", "3D asset inspection and mesh renaming workflow."],
    ]
    story.append(striped_table(files_table, [55 * mm, 112 * mm], styles))

    story.append(section_title("16. Mermaid Process Maps for Reuse", styles))
    story.append(
        small(
            "These Mermaid blocks are included as source appendices. They can be copied into GitHub, Notion, or documentation systems that support Mermaid rendering.",
            styles,
        )
    )
    story.append(
        mermaid_block(
            """
flowchart TD
    A[User opens app] --> B{Context}
    B -->|Shopify admin| C[Admin inventory dashboard]
    B -->|Customer or storefront| D[Configurator]
    D --> E[Load charms from Shopify]
    E --> F[Restore from share link or local device state]
    F --> G[Desktop or mobile UI]
    G --> H[3D viewer]
    G --> I[Charm browser]
    G --> J[Selection summary and actions]
            """,
            styles,
        )
    )
    story.append(
        mermaid_block(
            """
flowchart LR
    A[Open configurator] --> B[Choose slot]
    B --> C[Browse or search charms]
    C --> D[Add charm]
    D --> E[3D bracelet updates]
    E --> F{Next action}
    F --> G[Adjust or reorder]
    F --> H[Share stack]
    F --> I[Reset stack]
    F --> J[Add to cart]
            """,
            styles,
        )
    )
    story.append(
        mermaid_block(
            """
sequenceDiagram
    actor Customer
    participant UI as Configurator UI
    participant State as Reducer state
    participant Browser as URL and local storage
    participant Shopify as Cart flow

    Customer->>UI: Select slot and add charm
    UI->>State: Update present snapshot
    State->>Browser: Save snapshot and URL
    Customer->>UI: Share or add to cart
    UI->>Shopify: Send stack metadata and selected items
            """,
            styles,
        )
    )

    story.append(section_title("17. Verification Summary", styles))
    story.append(
        p(
            "A project type check was run after the recent configurator changes and completed successfully. This confirms that the current report reflects a codebase that is at least TypeScript-clean at generation time. No end-to-end browser test run was performed as part of this document generation process.",
            styles,
        )
    )
    story.append(
        small(
            "Generated artifact target: output/pdf/stacked-system-report.pdf",
            styles,
        )
    )

    story.append(PageBreak())
    story.append(section_title("18. Final Assessment", styles))
    story.append(
        p(
            "The STACKED app is more than a simple configurator. It is a layered product system that combines a shopper-facing customization journey, a Shopify-integrated cart pipeline, a robust 3D visualization engine, an admin-facing model governance dashboard, and a set of operational scripts that keep credentials and assets production-ready. The architecture is intentionally shared: the same normalized Shopify data and the same configurator core can support standalone use, storefront embedding, internal inventory review, and ongoing asset maintenance.",
            styles,
        )
    )
    story.append(
        p(
            "In handoff terms, the app covers customer acquisition and conversion work, visual merchandising, storefront integration, product data normalization, operational visibility into 3D assets, and background maintenance jobs that support reliable deployment. This report should serve as a full-system explanation for clients, operators, or internal teammates who need to understand how the entire process works from first load to cart completion and ongoing maintenance.",
            styles,
        )
    )

    return story


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(OUTPUT_PATH),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=24 * mm,
        bottomMargin=18 * mm,
        title="STACKED System Report",
        author="OpenAI Codex",
    )
    doc.build(build_story(), onFirstPage=header_footer, onLaterPages=header_footer)
    print(OUTPUT_PATH)


if __name__ == "__main__":
    main()
