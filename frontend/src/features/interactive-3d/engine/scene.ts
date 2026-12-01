// @ts-ignore
import * as THREE from 'three'
// @ts-ignore
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

// 场景只负责呈现和拾取，学科计算由课程提供。
export function createScene(host: HTMLElement, select: (id: string) => void) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#edf5f2')
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
  camera.position.set(8, 8, 11)
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  host.appendChild(renderer.domElement)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 0, 0)
  controls.enablePan = false
  controls.update()
  scene.add(new THREE.HemisphereLight(0xffffff, 0x79958b, 2.4))
  const light = new THREE.DirectionalLight(0xffffff, 2)
  light.position.set(4, 8, 5); scene.add(light)
  const objects = new Map<string, any>()
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const render = () => {
    const width = host.clientWidth, height = host.clientHeight
    if (!width || !height) return
    camera.aspect = width / height; camera.updateProjectionMatrix()
    renderer.setSize(width, height, false); renderer.render(scene, camera)
  }
  const observer = new ResizeObserver(render); observer.observe(host)
  controls.addEventListener('change', render)
  const click = (event: MouseEvent) => {
    const bounds = renderer.domElement.getBoundingClientRect()
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1)
    ray.setFromCamera(pointer, camera)
    const hit = ray.intersectObjects([...objects.values()])[0]
    if (hit) select(hit.object.userData.id)
  }
  renderer.domElement.addEventListener('click', click)
  return {
    addBox(id: string, position: [number, number, number], color: number) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, 1.5), new THREE.MeshStandardMaterial({ color }))
      mesh.position.set(...position); mesh.userData.id = id; scene.add(mesh); objects.set(id, mesh); render()
    },
    highlight(id: string) {
      objects.forEach((mesh, key) => { mesh.material.emissive.setHex(key === id ? 0x765800 : 0x000000) }); render()
    },
    render,
    dispose() {
      observer.disconnect(); controls.removeEventListener('change', render); controls.dispose()
      renderer.domElement.removeEventListener('click', click)
      objects.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose() })
      renderer.dispose(); renderer.domElement.remove()
    }
  }
}
