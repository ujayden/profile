import glightboxCssUrl from 'glightbox/dist/css/glightbox.min.css?url';

interface GLightboxInstance {
	openAt: (index?: number) => void;
}

type GLightboxFactory = (options: {
	selector: string;
	touchNavigation: boolean;
	loop: boolean;
	autoplayVideos: boolean;
}) => GLightboxInstance;

function loadStylesheet(href: string): Promise<void> {
	if (document.querySelector<HTMLLinkElement>('link[data-glightbox-css="loaded"]')) {
		return Promise.resolve();
	}

	document.querySelectorAll('link[data-glightbox-css]').forEach((el) => el.remove());

	return new Promise<void>((resolve, reject) => {
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = href;
		link.dataset.glightboxCss = 'loading';
		link.addEventListener(
			'load',
			() => {
				link.dataset.glightboxCss = 'loaded';
				resolve();
			},
			{ once: true },
		);
		link.addEventListener(
			'error',
			() => {
				link.remove();
				reject(new Error('Failed to load GLightbox stylesheet'));
			},
			{ once: true },
		);
		document.head.appendChild(link);
	});
}

export function initLazyGLightbox(): void {
	let loadPromise: Promise<GLightboxInstance> | null = null;
	let lightboxReady = false;
	let isOpening = false;

	const loadGLightbox = async (): Promise<GLightboxInstance> => {
		if (!loadPromise) {
			loadPromise = Promise.all([
				import('glightbox'),
				loadStylesheet(glightboxCssUrl),
			])
				.then(([mod]) => {
					const GLightbox = (mod.default ?? mod) as unknown as GLightboxFactory;
					return GLightbox({
						selector: '.glightbox',
						touchNavigation: true,
						loop: false,
						autoplayVideos: false,
					});
				})
				.catch((error) => {
					loadPromise = null;
					throw error;
				});
		}

		return loadPromise;
	};

	const onFirstClick = async (event: MouseEvent): Promise<void> => {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}

		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}

		const trigger = target.closest('.glightbox');
		if (!(trigger instanceof HTMLAnchorElement)) {
			return;
		}

		if (lightboxReady) {
			return;
		}

		event.preventDefault();

		if (isOpening) {
			return;
		}
		isOpening = true;

		const elements = Array.from(document.querySelectorAll('.glightbox'));
		const index = Math.max(0, elements.indexOf(trigger));

		try {
			const instance = await loadGLightbox();
			lightboxReady = true;
			document.removeEventListener('click', onFirstClick);
			instance.openAt(index);
		} catch (error) {
			console.error('Failed to load GLightbox:', error);
			window.location.assign(trigger.href);
		} finally {
			isOpening = false;
		}
	};

	document.addEventListener('click', onFirstClick);
}
