import leafletCssUrl from 'leaflet/dist/leaflet.css?url';
import type * as LeafletNamespace from 'leaflet';
import { isDeveloperOrigin } from './dev-mode';

const MAP_LOCATION: [number, number] = [22.3040, 114.1790];

function shouldLoadMap(): boolean {
	if (new URLSearchParams(window.location.search).get('loadMap') === '1') {
		return true;
	}
	return !isDeveloperOrigin();
}

function loadStylesheet(href: string): Promise<void> {
	if (document.querySelector<HTMLLinkElement>('link[data-leaflet-css="loaded"]')) {
		return Promise.resolve();
	}

	document.querySelectorAll('link[data-leaflet-css]').forEach((el) => el.remove());

	return new Promise<void>((resolve, reject) => {
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = href;
		link.dataset.leafletCss = 'loading';
		link.addEventListener(
			'load',
			() => {
				link.dataset.leafletCss = 'loaded';
				resolve();
			},
			{ once: true },
		);
		link.addEventListener(
			'error',
			() => {
				link.remove();
				reject(new Error('Failed to load Leaflet stylesheet'));
			},
			{ once: true },
		);
		document.head.appendChild(link);
	});
}

export function initLazyLocationMap(): void {
	const mapContainer = document.getElementById('location-map');
	if (!mapContainer || !shouldLoadMap()) {
		return;
	}

	const collapse = mapContainer.closest('.collapse');
	const toggle = collapse?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null;

	mapContainer.classList.add('map-ready');

	let isNearViewport = false;
	let map: LeafletNamespace.Map | null = null;
	let loadPromise: Promise<LeafletNamespace.Map> | null = null;
	let observer: IntersectionObserver | null = null;

	const ensureMap = (): Promise<LeafletNamespace.Map> => {
		if (!loadPromise) {
			loadPromise = Promise.all([
				import('leaflet'),
				loadStylesheet(leafletCssUrl),
			])
				.then(([mod]) => {
					const L = (mod.default ?? mod) as unknown as typeof LeafletNamespace;
					const mapInstance = L.map(mapContainer).setView(MAP_LOCATION, 13);

					const topoBase = L.tileLayer(
						'https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/basemap/WGS84/{z}/{x}/{y}.png',
						{
							maxZoom: 20,
							attribution:
								'&copy; <a href="https://api.portal.hkmapservice.gov.hk/disclaimer" target="_blank" rel="noopener noreferrer">Map from Lands Department</a>',
						},
					);

					const topoLabels = L.tileLayer(
						'https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/label/hk/en/WGS84/{z}/{x}/{y}.png',
						{
							maxZoom: 20,
						},
					);

					topoBase.addTo(mapInstance);
					topoLabels.addTo(mapInstance);

					const mapPinIcon = L.icon({
						iconUrl: '/idv_assets/images/map-pin.svg',
						iconSize: [36, 46],
						iconAnchor: [18, 42],
						popupAnchor: [0, -38],
					});
					L.marker(MAP_LOCATION, { icon: mapPinIcon }).addTo(mapInstance);

					const LandsLogoControl = L.Control.extend({
						onAdd() {
							const img = L.DomUtil.create('img');
							img.src = '/idv_assets/images/Lands_Department_logo.png';
							img.alt = 'Lands Department';
							img.style.width = '24px';
							img.style.opacity = '0.6';
							img.style.cursor = 'pointer';
							img.title = 'Lands Department';
							L.DomEvent.disableClickPropagation(img);
							img.onclick = () => {
								window.open(
									'https://api.portal.hkmapservice.gov.hk/disclaimer',
									'_blank',
									'noopener,noreferrer',
								);
							};
							return img;
						},
					});

					new LandsLogoControl({ position: 'bottomright' }).addTo(mapInstance);

					map = mapInstance;
					observer?.disconnect();
					observer = null;
					return mapInstance;
				})
				.catch((error) => {
					loadPromise = null;
					console.error('Failed to load Leaflet map:', error);
					throw error;
				});
		}

		return loadPromise;
	};

	const refreshMapSize = (): void => {
		setTimeout(() => {
			map?.invalidateSize();
		}, 300);
	};

	const maybeInitOrRefresh = (): void => {
		if (toggle && !toggle.checked) {
			return;
		}

		if (map) {
			refreshMapSize();
			return;
		}

		if (!isNearViewport) {
			return;
		}

		ensureMap()
			.then(() => {
				refreshMapSize();
			})
			.catch(() => {
				// Error already logged in ensureMap
			});
	};

	if ('IntersectionObserver' in window) {
		observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					isNearViewport = true;
					maybeInitOrRefresh();
				}
			},
			{ rootMargin: '250px 0px' },
		);
		observer.observe(collapse ?? mapContainer);
	} else {
		isNearViewport = true;
		maybeInitOrRefresh();
	}

	if (toggle) {
		toggle.addEventListener('change', () => {
			if (toggle.checked) {
				maybeInitOrRefresh();
			}
		});
	}
}
