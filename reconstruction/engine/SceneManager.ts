// Owns the Three.js scene graph, the map-anchored root and the layer groups.

import {
  AmbientLight,
  DirectionalLight,
  Group,
  HemisphereLight,
  Scene,
} from 'three'

export class SceneManager {
  readonly scene = new Scene()
  readonly anchor = new Group()
  readonly terrainGroup = new Group()
  readonly buildingsGroup = new Group()
  readonly infrastructureGroup = new Group()
  readonly facilitiesGroup = new Group()
  readonly floodGroup = new Group()
  readonly labelsGroup = new Group()

  constructor() {
    this.anchor.name = 'scene-root'
    this.terrainGroup.name = 'terrain-group'
    this.buildingsGroup.name = 'buildings-group'
    this.infrastructureGroup.name = 'infrastructure-group'
    this.facilitiesGroup.name = 'facilities-group'
    this.floodGroup.name = 'flood-group'
    this.labelsGroup.name = 'labels-group'
    this.anchor.add(
      this.terrainGroup,
      this.buildingsGroup,
      this.infrastructureGroup,
      this.facilitiesGroup,
      this.floodGroup,
      this.labelsGroup,
    )
    this.scene.add(this.anchor)

    // Lights live in world space, not under the map anchor. Low ambient with a
    // strong low sun keeps extruded masses readable instead of washed out.
    const ambient = new AmbientLight(0xffffff, 0.4)
    const hemisphere = new HemisphereLight(0xeef3ec, 0x8a7d68, 0.35)
    const sun = new DirectionalLight(0xfff2dc, 1.6)
    sun.position.set(-5000, 7000, 6500)
    sun.target.position.set(0, 0, 0)
    this.scene.add(ambient, hemisphere, sun, sun.target)
  }
}
