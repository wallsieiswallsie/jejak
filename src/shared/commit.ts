type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// onChange React berjalan pada setiap ketukan. Panel editor menyimpan sesudah isian selesai,
// yaitu pada peristiwa change bawaan, supaya satu isian menjadi satu langkah urungkan.
export function commitOn(run: (control: Control) => void) {
  const listen = (event: Event) => run(event.target as Control);
  return (node: HTMLElement | null) => {
    if (!node) return;
    node.addEventListener('change', listen);
    return () => node.removeEventListener('change', listen);
  };
}
