"""Replacement meshes in the bind pose of the playable cast."""
from math import cos


def build(parts, dog, pivot, ball, limb, curl, surface):
    # Keep the mastiff's face, jaws and articulated legs. Build the body, ears,
    # tail and blade afresh. Each palette runs from shadow to hot edge.
    palettes = {
        "Ember": ("371737", "AB2931", "FF6620", "FFE372"),
        "Frost": ("142E63", "4482C6", "73E9FF", "F4FFFF"),
        "Volt": ("231745", "6835AF", "FFBF12", "FFFC93"),
    }
    result = []

    def linear(c):
        return tuple(((int(c[i:i+2], 16)/255+.055)/1.055)**2.4 for i in (0,2,4)) + (1,)

    for index, (name, (ink, mid, bright, edge)) in enumerate(palettes.items()):
        x = (index-1)*3
        body = pivot(name+"Hound", (x,0,0))
        body.rotation_euler.z = 1.1
        result.append(body)
        nodes = {"Hound": body}
        for src in dog.children_recursive:
            if src not in parts:
                continue
            obj = pivot(name+src.name, parent=nodes[src.parent.name])
            obj.matrix_basis = src.matrix_basis.copy()
            nodes[src.name] = obj
            if src.name.startswith("Ear") or src.name == "Tail":
                continue
            verts, faces, colors, shading = parts[src]
            dye = {linear("5B5757"): linear([mid,edge,ink][index]),
                   linear("666060"): linear(bright), linear("684333"): linear(bright),
                   linear("454144"): linear([ink,mid,mid][index])}
            parts[obj] = (verts.copy(), faces.copy(), [dye.get(c,c) for c in colors], shading.copy())
        head, tail = nodes["Muzzle"], nodes["Tail"]
        ball(body, ink, (0,.62,0), (.285,.299,.57))
        # Different cuts of the knitted coat, with shaped hems and a metal collar.
        for j in range(7):
            z = -.46 + j*.13
            r = .245 + .085*cos(z*3.2)
            color = [[ink,mid,ink,mid,bright,mid,ink],
                     [mid,edge,mid,bright,mid,edge,mid],
                     [ink,mid,ink,bright,ink,mid,ink]][index][j]
            limb(body,color,[(0,.64,z),(0,.64,z+.065),(0,.64,z+.132)],
                 [r,r+.016,.245+.085*cos((z+.132)*3.2)],24)
        limb(body, bright, [(0,.68,.29),(0,.69,.36),(0,.71,.41)], [.32,.326,.28],24)
        for s in (-1,1):
            ear = nodes["Ear"+str(s)]
            for leg in ("Fore","Hind"):
                paw = nodes[leg+str(s)]
                limb(paw,mid,[(0,-.23,0),(0,-.32,-.03),(0,-.49,0)],[.094,.115,.078],10)
                limb(paw,bright,[(0,-.26,0),(0,-.31,-.02)],[.118,.119])
                ball(paw,ink,(0,-.51,.04),(.103,.074,.125))
            ball(body,ink,(s*.318,.68,.21),(.049,.146,.146))
            ball(body,edge,(s*.351,.68,.21),(.036,.091,.091),8)
            curl(head,bright,[(s*.06,.1,.215),(s*.15,.137,.184),(s*.23,.15,.09)],[.009,.031,.002])
            if name == "Ember":
                # Swept ram horns and a double row of curling lion locks.
                curl(ear,ink,[(0,0,0),(s*.085,-.13,-.025),(s*.11,-.29,-.13)],[.08,.119,.02])
                curl(head,bright,[(s*.16,.16,0),(s*.214,.3,-.045),(s*.204,.37,-.18),(s*.145,.46,-.19)],[.094,.073,.04,.001])
                for j in range(5):
                    z=.25-j*.14
                    curl(body,mid if j%2 else bright,[(s*.14,.81,z),(s*.19,.97,z-.09),
                         (s*.17,1.01+.15*(1-j/5),z-.27),(s*.14,1.13+.16*(1-j/5),z-.31)],
                         [.131,.122,.052,.002])
                    curl(body,bright,[(s*.27,.69,z),(s*.315,.74,z-.12),(s*.28,.83,z-.24)],[.055,.065,.003])
            elif name == "Frost":
                # Fox ears and a fan of cut ice over a white winter ruff.
                limb(ear,mid,[(0,0,0),(s*.055,.123,-.03),(s*.09,.34,-.087)],[.115,.096,.002],6,False)
                limb(ear,edge,[(0,.018,.065),(s*.042,.115,.033),(s*.087,.282,-.04)],[.056,.059,.001],5,False)
                for j in range(5):
                    z=.19-j*.12
                    limb(body,bright if j%2 else edge,[(s*.11,.8,z),(s*.21,.99,z-.08),
                         (s*.29,1.44-j*.09,z-.26)],[.098,.123,.001],5,False)
                    limb(body,edge,[(s*.185,.72,z),(s*.28,.66,z-.06),(s*.34,.53,z-.17)],[.089,.097,.001],6,False)
            else:
                # Lightning ears, swept cheek fins and a split thunder cape.
                limb(ear,bright,[(0,-.08,0),(s*.065,.064,-.064),(s*.116,.235,-.348)],[.069,.105,.001],5,False)
                limb(ear,mid,[(s*.057,-.04,0),(s*.095,.04,-.09),(s*.14,.099,-.33)],[.068,.076,.002],5,False)
                for j in range(3):
                    y=.89-j*.12
                    limb(body,[mid,bright,ink][j],[(s*.19,y,.22),(s*.31,y+.019,-.08),(s*.36,y+.19,-.69+j*.075)],[.102,.122,.002],5,False)
                limb(head,edge,[(s*.21,.009,.13),(s*.255,.045,.05),(s*.284,.083,-.1)],[.017,.036,.001],5)
        if name=="Ember":
            curl(tail,bright,[(0,0,0),(0,.09,-.245),(0,.32,-.3),(0,.51,-.236),(0,.67,-.305)],[.075,.146,.132,.068,.002])
        elif name=="Frost":
            for s in (-1,0,1):
                limb(tail,edge if s else bright,[(0,0,0),(s*.102,.097,-.25),(s*.19,.23+s*.15,-.56)],[.054,.104,.001],5,False)
        else:
            limb(tail,bright,[(0,0,0),(0,.09,-.39),(0,.26,-.266),(0,.51,-.57)],[.061,.105,.096,.005],5,False)

        # Blade coordinates are distance along the grip and transverse offset.
        blade = pivot(name+"Stick",(x-.6,1.67,0))
        blade.rotation_euler.z = 1.3
        result.append(blade)
        def pt(d,w=0,h=0):
            return (h,.64*d+.768*w,.768*d-.64*w)
        limb(blade,ink,[pt(-.23),pt(.28)],[.052,.057],10)
        for j in range(5):
            limb(blade,bright,[pt(-.22+j*.1),pt(-.19+j*.1)],[.056,.058])
        ball(blade,bright,pt(-.23),(.078,)*3,8)
        for s in (-1,1):
            limb(blade,bright,[pt(.23),pt(.21,s*.18),pt(.34,s*.285)],[.08,.055,.004],6,False)
        def bevel(rows,color):
            surface(blade,color,[[pt(d,lo),pt(d,(lo+hi)/2,-r),pt(d,hi),pt(d,(lo+hi)/2,r)]
                                 for d,lo,hi,r in rows],False)
        if name=="Ember":
            bevel([(.22,-.064,.07,.048),(.45,-.12,.163,.085),(.72,-.17,.108,.092),
                   (1,-.097,.173,.055),(1.28,.193,.196,.001)],mid)
            for j in range(3):
                d=.33+j*.22
                bevel([(d,.02,.12,.071),(d+.153,.04,.258,.052),(d+.39,.125,.13,.001)],bright)
            curl(blade,edge,[pt(.26,-.05),pt(.69,-.157),pt(1,-.1),pt(1.28,.193)],[.022,.032,.026,.001])
        elif name=="Frost":
            bevel([(.21,-.06,.06,.042),(.54,-.147,.147,.093),(.98,-.09,.09,.05),(1.36,-.001,.001,.001)],bright)
            for s in (-1,1):
                limb(blade,edge,[pt(.24,s*.05),pt(.49,s*.144),pt(.88,s*.244)],[.037,.074,.001],5,False)
            limb(blade,edge,[pt(.28),pt(.59),pt(1.32)],[.048,.098,.002],5,False)
        else:
            bevel([(.21,-.04,.08,.06),(.58,-.199,.04,.071),(.63,-.18,.24,.09),
                   (.77,-.032,.224,.06),(1.31,-.069,-.066,.001)],bright)
            for s in (-1,1):
                limb(blade,edge,[pt(.26,0,s*.06),pt(.61,-.104,s*.074),pt(.697,.116,s*.08),pt(1.29,-.062)],[.02,.023,.023,.002],6)
        ball(blade,edge,pt(.235),(.097,)*3,8)
    return result
