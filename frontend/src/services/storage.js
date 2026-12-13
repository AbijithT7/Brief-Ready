const prefix = 'briefready.v1.'
export const mockPrefix = prefix + 'mock.'

export function readStored(key) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : null
  } catch {
    throw new Error('This browser could not read the saved brief. Check that site storage is available and try again.')
  }
}

export function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    throw new Error('This browser could not save your changes. Check the available site storage and try again.')
  }
  return value
}

export function readNotes(scope, id) {
  return { originals: {}, completed: {}, manual: [], ...readStored(`${prefix}notes.${scope}.${id}`) }
}

export function changeNotes(scope, id, transform) {
  return writeStored(`${prefix}notes.${scope}.${id}`, transform(readNotes(scope, id)))
}
