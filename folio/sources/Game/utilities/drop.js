/**
 * A mesh that never comes back. Its shape alone is not all: the renderer keeps a record of each mesh it has drawn until the mesh says that it
 * is gone, and a plain one never says so by itself. The material stays: others use it too
 */
export const drop = (mesh) =>
{
    if(!mesh)
        return
    mesh.removeFromParent()
    mesh.geometry.dispose()
    mesh.dispose ? mesh.dispose() : mesh.dispatchEvent({ type: 'dispose' })
}
