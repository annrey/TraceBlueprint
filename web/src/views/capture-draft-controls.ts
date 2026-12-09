import { captureRegion, draftCaptureBundle } from '../capture-draft';
import { joinCaptureAndScan, listScanSources, type JoinResult } from '../capture-join';
import { hotspotPercent, type Region } from '../capture';
import { nodeCaption, type Node } from '../graph';
import { esc } from '../inspector';
import type { Bundle } from '../state';

export function captureDraftMarkup(targets: readonly Node[]) {
  return `<button type="button" class="capture-draw" aria-expanded="false">Map region</button>
    <form class="capture-draft" hidden>
      <p>Draw a rectangle on the screenshot, or enter its pixel bounds. Export a separate bundle; the current review stays unchanged.</p>
      <div class="capture-bounds">
        <label>X <input name="x" type="number" min="0" required></label><label>Y <input name="y" type="number" min="0" required></label>
        <label>Width <input name="width" type="number" min="1" required></label><label>Height <input name="height" type="number" min="1" required></label>
      </div>
      <label>Map to <select name="target"><option value="">New visual target (no code link)</option>${targets.map(node =>
        `<option value="${esc(node.id)}">${esc(nodeCaption(node))} · ${esc(node.id)}</option>`).join('')}</select></label>
      <label>New target name <input name="label" required maxlength="100"></label>
      <button type="submit">Export region draft</button>
      <p class="capture-draft-status" role="status"></p>
      <fieldset class="capture-join">
        <legend>Join a selected scan</legend>
        <p>Choose a scan bundle, or the scan command's JSON. This writes one new snapshot with this region and that scan. The proposed link stays unconfirmed, and the source project stays unchanged.</p>
        <label>Scan bundle <input name="scan" type="file" accept="application/json,.json"></label>
        <label>Scan snapshot <select name="scanSnapshot" disabled><option value="">Choose a scan snapshot</option></select></label>
        <label>Source node <select name="source" disabled><option value="">Choose a source node</option></select></label>
        <button type="button" class="capture-join-export">Export joined draft</button>
        <p class="capture-join-status" role="status"></p>
      </fieldset>
    </form>`;
}

export function wireCaptureDraft(
  mount: HTMLElement, frame: HTMLElement, size: Pick<Region, 'width' | 'height'>, bundle: Bundle, snapshotId: string,
  closePicker: () => void,
) {
  const toggle = mount.querySelector<HTMLButtonElement>('.capture-draw')!;
  const form = mount.querySelector<HTMLFormElement>('.capture-draft')!;
  const bounds = (['x', 'y', 'width', 'height'] as const).map(key =>
    [key, form.elements.namedItem(key) as HTMLInputElement] as const);
  const target = form.querySelector<HTMLSelectElement>('select[name="target"]')!;
  const name = form.querySelector<HTMLInputElement>('input[name="label"]')!;
  const status = form.querySelector<HTMLElement>('.capture-draft-status')!;
  const scanFile = form.querySelector<HTMLInputElement>('input[name="scan"]')!;
  const scanSnapshot = form.querySelector<HTMLSelectElement>('select[name="scanSnapshot"]')!;
  const sourceSelect = form.querySelector<HTMLSelectElement>('select[name="source"]')!;
  const joinStatus = form.querySelector<HTMLElement>('.capture-join-status')!;
  const joinExport = form.querySelector<HTMLButtonElement>('.capture-join-export')!;
  let selectedScan: unknown;
  const box = document.createElement('div');
  box.className = 'capture-draft-box';
  box.hidden = true;
  frame.append(box);
  let gesture: { pointerId: number; first: { x: number; y: number } } | undefined;

  const draw = (region?: Region) => {
    box.hidden = !region || form.hidden;
    if (!region) return;
    const percentages = hotspotPercent(region, size);
    for (const axis of ['left', 'top', 'width', 'height'] as const) box.style[axis] = percentages[axis] + '%';
  };
  const fromInputs = () => Object.fromEntries(bounds.map(([key, input]) => [key, input.valueAsNumber])) as Region;
  form.addEventListener('input', () => {
    const { x, y, width, height } = fromInputs();
    draw(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= size.width && y + height <= size.height
      ? { x, y, width, height } : undefined);
  });
  toggle.onclick = () => {
    closePicker();
    form.hidden = !form.hidden;
    if (gesture) {
      const { pointerId } = gesture;
      gesture = undefined;
      if (frame.hasPointerCapture(pointerId)) frame.releasePointerCapture(pointerId);
    }
    toggle.setAttribute('aria-expanded', String(!form.hidden));
    toggle.textContent = form.hidden ? 'Map region' : 'Cancel mapping';
    frame.classList.toggle('capture-drawing', !form.hidden);
    frame.querySelectorAll<HTMLButtonElement>('.capture-hotspot').forEach(button => { button.disabled = !form.hidden; });
    if (form.hidden) {
      // Cancel the unsaved mapping; reopening starts with blank bounds and target.
      form.reset();
      name.disabled = false;
      status.textContent = '';
      selectedScan = undefined;
      clearScanChoices();
      joinStatus.textContent = '';
    }
    draw();
  };
  target.onchange = () => { name.disabled = !!target.value; };
  const point = (event: PointerEvent) => {
    const frameRect = frame.getBoundingClientRect();
    return { x: (event.clientX - frameRect.left) * size.width / frameRect.width,
      y: (event.clientY - frameRect.top) * size.height / frameRect.height };
  };
  frame.addEventListener('pointerdown', event => {
    if (form.hidden || event.button !== 0 || !event.isPrimary || gesture) return;
    event.preventDefault();
    gesture = { pointerId: event.pointerId, first: point(event) };
    frame.setPointerCapture(event.pointerId);
    draw();
  });
  frame.addEventListener('pointermove', event => {
    if (gesture && gesture.pointerId === event.pointerId) draw(captureRegion(gesture.first, point(event), size));
  });
  frame.addEventListener('pointerup', event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const region = captureRegion(gesture.first, point(event), size);
    gesture = undefined;
    if (region) {
      for (const [key, input] of bounds) input.value = String(region[key]);
      draw(region);
    } else form.dispatchEvent(new Event('input'));
  });
  frame.addEventListener('lostpointercapture', event => {
    if (gesture?.pointerId !== event.pointerId) return;
    gesture = undefined;
    form.dispatchEvent(new Event('input'));
  });
  const clearScanChoices = () => {
    scanSnapshot.innerHTML = '<option value="">Choose a scan snapshot</option>';
    sourceSelect.innerHTML = '<option value="">Choose a source node</option>';
    scanSnapshot.disabled = true;
    sourceSelect.disabled = true;
  };
  const fillSources = (snapshotIdValue: string) => {
    const listed = listScanSources(selectedScan);
    const snapshot = listed.result === 'listed'
      ? listed.snapshots.find(item => item.id === snapshotIdValue)
      : undefined;
    sourceSelect.innerHTML = '<option value="">Choose a source node</option>' + (snapshot?.sources ?? [])
      .map(item => `<option value="${esc(item.id)}">${esc(item.label)} · ${esc(item.id)}</option>`).join('');
    sourceSelect.disabled = !snapshot;
  };
  scanFile.onchange = () => {
    const file = scanFile.files?.[0];
    selectedScan = undefined;
    clearScanChoices();
    joinStatus.textContent = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      joinStatus.textContent = 'This scan file is larger than 8 MiB.';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (!form.isConnected || scanFile.files?.[0] !== file) return;
      try {
        selectedScan = JSON.parse(String(reader.result));
      } catch {
        selectedScan = undefined;
        joinStatus.textContent = joinStatusText({ result: 'scan-invalid' });
        return;
      }
      const listed = listScanSources(selectedScan);
      if (listed.result !== 'listed') {
        selectedScan = undefined;
        joinStatus.textContent = joinStatusText(listed);
        return;
      }
      scanSnapshot.innerHTML = '<option value="">Choose a scan snapshot</option>' + listed.snapshots
        .map(item => `<option value="${esc(item.id)}">${esc(item.label)} · ${esc(item.id)}</option>`).join('');
      scanSnapshot.disabled = false;
      joinStatus.textContent = 'Choose the scan snapshot and the source node. The join does not confirm the link.';
    };
    reader.onerror = () => { joinStatus.textContent = 'Could not read the selected scan file.'; };
    reader.readAsText(file);
  };
  scanSnapshot.onchange = () => fillSources(scanSnapshot.value);
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const draft = draftCaptureBundle(bundle, snapshotId, fromInputs(),
        target.value ? { existingId: target.value } : { label: name.value });
      downloadBundle(form, 'capture-region-draft.bundle.json', draft);
      status.textContent = 'Exported a separate review bundle. Open it to continue mapping; existing findings stay on the original bundle.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Could not export the region draft.';
    }
  };
  joinExport.onclick = () => {
    if (!form.reportValidity()) return;
    const outcome = joinCaptureAndScan(
      bundle,
      snapshotId,
      fromInputs(),
      target.value ? { existingId: target.value } : { label: name.value },
      selectedScan,
      scanSnapshot.value,
      sourceSelect.value,
      'leave-unconfirmed',
    );
    if (outcome.result !== 'joined-unconfirmed') {
      joinStatus.textContent = joinStatusText(outcome);
      return;
    }
    downloadBundle(form, 'capture-scan-join.bundle.json', outcome.bundle);
    joinStatus.textContent = joinStatusText(outcome);
  };
}

function downloadBundle(form: HTMLFormElement, filename: string, bundle: Bundle) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  form.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function joinStatusText(result: JoinResult): string {
  switch (result.result) {
    case 'joined-unconfirmed':
      return 'Exported one snapshot. The proposed link is unconfirmed. Confirmation is a later explicit act. The source project was not modified.';
    case 'refused-confirmed':
      return 'The join did not confirm the proposed link.';
    case 'region-invalid':
      return 'The region must fit inside the frame, and the target needs a single-line name.';
    case 'capture-invalid':
      return 'This snapshot has no valid captured frame.';
    case 'scan-invalid':
      return 'Choose a scan bundle with an unconfirmed scan snapshot.';
    case 'source-missing':
      return 'Choose a source node from the selected scan.';
    case 'id-conflict':
      return 'The region target and a scan node use the same id. The join did not write a snapshot.';
    default: {
      const unexpected: never = result;
      return unexpected;
    }
  }
}
